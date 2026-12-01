import { Context } from '@temporalio/activity';
import { config } from '../../utils/config';
import { logger } from '../../utils/logger';
import { SupplierHotel, SupplierKey } from '../../utils/types';

async function fetchSupplierHotels(supplier: SupplierKey, city: string): Promise<SupplierHotel[]> {
  const endpoint = `${config.supplierBaseUrl}/${supplier}/hotels?city=${encodeURIComponent(city)}`;
  const activityInfo = Context.current().info;

  logger.info(
    {
      supplier,
      city,
      endpoint,
      attempt: activityInfo.attempt,
      workflowId: activityInfo.workflowExecution?.workflowId,
    },
    'Fetching hotels from supplier',
  );

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), config.supplierTimeoutMs);

  try {
    const response = await fetch(endpoint, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      const body = await response.text().catch(() => '');
      throw new Error(
        `${supplier} responded with HTTP ${response.status}: ${body || response.statusText}`,
      );
    }

    const data = (await response.json()) as unknown;
    if (!Array.isArray(data)) {
      throw new Error(`${supplier} returned unexpected non-array payload`);
    }

    logger.info(
      { supplier, city, count: data.length },
      'Successfully fetched hotels from supplier',
    );
    return data as SupplierHotel[];
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    logger.error(
      { supplier, city, attempt: activityInfo.attempt, error: message },
      'Supplier hotel fetch failed',
    );
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

export async function fetchSupplierAHotels(city: string): Promise<SupplierHotel[]> {
  return fetchSupplierHotels('supplierA', city);
}

export async function fetchSupplierBHotels(city: string): Promise<SupplierHotel[]> {
  return fetchSupplierHotels('supplierB', city);
}
