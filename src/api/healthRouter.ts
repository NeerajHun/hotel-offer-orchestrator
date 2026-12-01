import { Request, Response, Router } from 'express';
import Redis from 'ioredis';
import { TemporalOrchestrator } from '../temporal/client';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import { ComponentHealth, HealthCheckResponse, SupplierKey } from '../utils/types';

export interface HealthRouterDependencies {
  redis: Redis;
  orchestrator: TemporalOrchestrator;
  probeSupplier?: (supplier: SupplierKey) => Promise<void>;
}

async function runProbe(probeFn: () => Promise<void>): Promise<ComponentHealth> {
  const startedAt = Date.now();
  try {
    await probeFn();
    return {
      status: 'up',
      latencyMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      status: 'down',
      latencyMs: Date.now() - startedAt,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

async function defaultSupplierProbe(supplier: SupplierKey): Promise<void> {
  const url = `${config.supplierBaseUrl}/${supplier}/hotels?city=delhi`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Math.min(config.supplierTimeoutMs, 3000));

  try {
    const response = await fetch(url, {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`${supplier} probe failed with HTTP ${response.status}`);
    }
  } finally {
    clearTimeout(timeout);
  }
}

export function createHealthRouter({
  redis,
  orchestrator,
  probeSupplier = defaultSupplierProbe,
}: HealthRouterDependencies): Router {
  const router = Router();

  router.get('/health', async (_req: Request, res: Response) => {
    const [supplierA, supplierB, redisHealth, temporal] = await Promise.all([
      runProbe(() => probeSupplier('supplierA')),
      runProbe(() => probeSupplier('supplierB')),
      runProbe(async () => {
        const pong = await redis.ping();
        if (pong !== 'PONG') {
          throw new Error(`Unexpected Redis PING response: ${pong}`);
        }
      }),
      runProbe(() => orchestrator.checkHealth()),
    ]);

    const allHealthy =
      supplierA.status === 'up' &&
      supplierB.status === 'up' &&
      redisHealth.status === 'up' &&
      temporal.status === 'up';

    const payload: HealthCheckResponse = {
      status: allHealthy ? 'ok' : 'degraded',
      timestamp: new Date().toISOString(),
      components: {
        supplierA,
        supplierB,
        redis: redisHealth,
        temporal,
      },
    };

    if (!allHealthy) {
      logger.warn({ health: payload }, 'Health check reported degraded component(s)');
    }

    res.status(allHealthy ? 200 : 503).json(payload);
  });

  return router;
}
