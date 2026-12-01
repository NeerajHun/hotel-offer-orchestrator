import { NextFunction, Request, Response, Router } from 'express';
import { ValidationError } from '../utils/errors';
import { logger } from '../utils/logger';
import { SupplierHotel, SupplierKey } from '../utils/types';
import { SUPPLIER_A_HOTELS, SUPPLIER_B_HOTELS } from './mockData';
import {
  getSupplierStatuses,
  isSupplierDown,
  normalizeSupplierKey,
  setSupplierDown,
} from './supplierState';

export interface SupplierRouterDependencies {
  onStatusChanged?: () => Promise<void>;
}

function filterByCity(hotels: SupplierHotel[], cityQuery: unknown): SupplierHotel[] {
  if (typeof cityQuery !== 'string' || cityQuery.trim() === '') {
    return hotels;
  }
  const target = cityQuery.trim().toLowerCase();
  return hotels.filter((hotel) => hotel.city.toLowerCase() === target);
}

function createSupplierHandler(supplier: SupplierKey, dataset: SupplierHotel[]) {
  return (req: Request, res: Response): void => {
    const simulatedHeaderDown = req.header('x-simulate-failure') === 'true';
    if (isSupplierDown(supplier) || simulatedHeaderDown) {
      logger.warn({ supplier, simulatedHeaderDown }, 'Mock supplier is currently simulated as DOWN');
      res.status(503).json({
        error: 'SERVICE_UNAVAILABLE',
        message: `${supplier} is temporarily unavailable (simulated outage)`,
      });
      return;
    }

    const filtered = filterByCity(dataset, req.query.city);
    res.status(200).json(filtered);
  };
}

function parseDownFlag(body: unknown, query: unknown): boolean | null {
  if (body && typeof body === 'object') {
    const record = body as Record<string, unknown>;
    if (typeof record.down === 'boolean') {
      return record.down;
    }
    if (typeof record.status === 'string') {
      const normalized = record.status.trim().toLowerCase();
      if (normalized === 'down' || normalized === 'offline') return true;
      if (normalized === 'up' || normalized === 'online' || normalized === 'healthy') return false;
    }
  }

  if (typeof query === 'string') {
    const normalized = query.trim().toLowerCase();
    if (normalized === 'true' || normalized === '1') return true;
    if (normalized === 'false' || normalized === '0') return false;
  }

  return null;
}

export function createSupplierRouter(deps: SupplierRouterDependencies = {}): Router {
  const router = Router();

  router.get('/supplierA/hotels', createSupplierHandler('supplierA', SUPPLIER_A_HOTELS));
  router.get('/supplierB/hotels', createSupplierHandler('supplierB', SUPPLIER_B_HOTELS));

  router.get('/mock/supplier/status', (_req: Request, res: Response) => {
    const statuses = getSupplierStatuses();
    res.status(200).json({
      supplierA: statuses.supplierA ? 'down' : 'up',
      supplierB: statuses.supplierB ? 'down' : 'up',
      flags: statuses,
    });
  });

  router.post(
    '/mock/supplier/:supplier/status',
    async (req: Request, res: Response, next: NextFunction) => {
      try {
        const supplierKey = normalizeSupplierKey(req.params.supplier);
        if (!supplierKey) {
          throw new ValidationError(
            `Unknown supplier "${req.params.supplier}". Expected "supplierA" or "supplierB".`,
          );
        }

        const down = parseDownFlag(req.body, req.query.down);
        if (down === null) {
          throw new ValidationError(
            'Request must specify { "down": true | false } or { "status": "up" | "down" }.',
          );
        }

        const updated = setSupplierDown(supplierKey, down);
        if (deps.onStatusChanged) {
          await deps.onStatusChanged();
        }

        logger.info({ supplier: supplierKey, down, updated }, 'Mock supplier status updated');
        res.status(200).json({
          supplier: supplierKey,
          status: down ? 'down' : 'up',
          suppliers: {
            supplierA: updated.supplierA ? 'down' : 'up',
            supplierB: updated.supplierB ? 'down' : 'up',
          },
        });
      } catch (error) {
        next(error);
      }
    },
  );

  return router;
}
