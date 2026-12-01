import express, { Express, NextFunction, Request, Response } from 'express';
import Redis from 'ioredis';
import { createHealthRouter } from './api/healthRouter';
import { createHotelsRouter } from './api/hotelsRouter';
import { HotelCache } from './services/redis/hotelCacheService';
import { createSupplierRouter } from './suppliers/supplierRouter';
import { TemporalOrchestrator } from './temporal/client';
import { AppError } from './utils/errors';
import { logger } from './utils/logger';
import { SupplierKey } from './utils/types';

export interface AppDependencies {
  redis: Redis;
  hotelCache: HotelCache;
  orchestrator: TemporalOrchestrator;
  probeSupplier?: (supplier: SupplierKey) => Promise<void>;
}

export function createApp(deps: AppDependencies): Express {
  const app = express();

  app.use(express.json());

  app.use((req: Request, res: Response, next: NextFunction) => {
    const startedAt = Date.now();
    res.on('finish', () => {
      logger.info(
        {
          method: req.method,
          path: req.originalUrl,
          statusCode: res.statusCode,
          durationMs: Date.now() - startedAt,
        },
        'HTTP request completed',
      );
    });
    next();
  });

  app.use(
    createSupplierRouter({
      onStatusChanged: () => deps.hotelCache.invalidateAll(),
    }),
  );

  app.use('/api', createHotelsRouter({ hotelCache: deps.hotelCache, orchestrator: deps.orchestrator }));

  app.use(
    createHealthRouter({
      redis: deps.redis,
      orchestrator: deps.orchestrator,
      probeSupplier: deps.probeSupplier,
    }),
  );

  app.use((_req: Request, res: Response) => {
    res.status(404).json({
      error: 'NOT_FOUND',
      message: 'The requested endpoint does not exist.',
    });
  });

  app.use((err: Error, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof AppError) {
      logger.warn(
        { path: req.originalUrl, statusCode: err.statusCode, code: err.code, message: err.message },
        'Handled application error',
      );
      res.status(err.statusCode).json({
        error: err.code,
        message: err.message,
      });
      return;
    }

    logger.error({ err, path: req.originalUrl }, 'Unhandled server error');
    res.status(500).json({
      error: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred.',
    });
  });

  return app;
}
