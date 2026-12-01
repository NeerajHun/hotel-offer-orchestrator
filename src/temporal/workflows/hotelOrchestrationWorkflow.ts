import { ApplicationFailure, log, proxyActivities } from '@temporalio/workflow';
import type * as activities from '../activities/hotelActivities';
import type { OrchestratedHotel, SupplierHotel } from '../../utils/types';
import { deduplicateHotels } from './deduplicate';

const { fetchSupplierAHotels, fetchSupplierBHotels } = proxyActivities<typeof activities>({
  startToCloseTimeout: '10s',
  retry: {
    initialInterval: '500ms',
    backoffCoefficient: 2,
    maximumInterval: '5s',
    maximumAttempts: 3,
  },
});

export async function hotelOrchestrationWorkflow(city: string): Promise<OrchestratedHotel[]> {
  log.info('Starting hotel orchestration workflow', { city });

  const [resultA, resultB] = await Promise.allSettled([
    fetchSupplierAHotels(city),
    fetchSupplierBHotels(city),
  ]);

  let supplierAHotels: SupplierHotel[] = [];
  let supplierBHotels: SupplierHotel[] = [];

  if (resultA.status === 'fulfilled') {
    supplierAHotels = resultA.value;
  } else {
    log.warn('Supplier A activity failed; continuing with healthy supplier(s)', {
      city,
      reason: String(resultA.reason),
    });
  }

  if (resultB.status === 'fulfilled') {
    supplierBHotels = resultB.value;
  } else {
    log.warn('Supplier B activity failed; continuing with healthy supplier(s)', {
      city,
      reason: String(resultB.reason),
    });
  }

  if (resultA.status === 'rejected' && resultB.status === 'rejected') {
    throw ApplicationFailure.nonRetryable(
      'Both Supplier A and Supplier B failed to return hotel offers',
      'ALL_SUPPLIERS_FAILED',
      {
        supplierAError: String(resultA.reason),
        supplierBError: String(resultB.reason),
      },
    );
  }

  const deduplicated = deduplicateHotels(supplierAHotels, supplierBHotels);

  log.info('Completed hotel orchestration workflow', {
    city,
    supplierACount: supplierAHotels.length,
    supplierBCount: supplierBHotels.length,
    deduplicatedCount: deduplicated.length,
  });

  return deduplicated;
}
