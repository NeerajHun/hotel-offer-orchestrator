import { NextFunction, Request, Response, Router } from 'express';
import { HotelCache } from '../services/redis/hotelCacheService';
import { TemporalOrchestrator } from '../temporal/client';
import { UpstreamError, ValidationError } from '../utils/errors';
import { logger } from '../utils/logger';
import { OrchestratedHotel } from '../utils/types';

export interface HotelsRouterDependencies {
  hotelCache: HotelCache;
  orchestrator: TemporalOrchestrator;
}

function parseOptionalPrice(raw: unknown, fieldName: string): number | undefined {
  if (raw === undefined) {
    return undefined;
  }
  if (typeof raw !== 'string') {
    throw new ValidationError(`Query parameter "${fieldName}" must be a single numeric value.`);
  }
  const trimmed = raw.trim();
  if (trimmed === '') {
    return undefined;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) {
    throw new ValidationError(
      `Query parameter "${fieldName}" must be a valid non-negative number.`,
    );
  }
  return parsed;
}

export function validateHotelsQuery(query: Request['query']): {
  city: string;
  minPrice?: number;
  maxPrice?: number;
  refresh: boolean;
} {
  const rawCity = query.city;
  if (typeof rawCity !== 'string' || rawCity.trim() === '') {
    throw new ValidationError('Query parameter "city" is required and must be a non-empty string.');
  }

  const minPrice = parseOptionalPrice(query.minPrice, 'minPrice');
  const maxPrice = parseOptionalPrice(query.maxPrice, 'maxPrice');

  if (minPrice !== undefined && maxPrice !== undefined && minPrice > maxPrice) {
    throw new ValidationError('Query parameter "minPrice" cannot be greater than "maxPrice".');
  }

  const refresh = query.refresh === 'true';

  return {
    city: rawCity.trim().toLowerCase(),
    minPrice,
    maxPrice,
    refresh,
  };
}

function toStrictResponse(hotels: OrchestratedHotel[]): OrchestratedHotel[] {
  return hotels.map((hotel) => ({
    name: hotel.name,
    price: hotel.price,
    supplier: hotel.supplier,
    commissionPct: hotel.commissionPct,
  }));
}

export function createHotelsRouter({ hotelCache, orchestrator }: HotelsRouterDependencies): Router {
  const router = Router();

  router.get('/hotels', async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { city, minPrice, maxPrice, refresh } = validateHotelsQuery(req.query);

      if (!refresh) {
        const cached = await hotelCache.getHotelsByPriceRange(city, minPrice, maxPrice);
        if (cached !== null) {
          logger.info(
            { city, minPrice, maxPrice, count: cached.length, cacheHit: true },
            'Served hotel offers from Redis cache',
          );
          res.status(200).json(toStrictResponse(cached));
          return;
        }
      }

      logger.info(
        { city, minPrice, maxPrice, cacheHit: false, refresh },
        'Cache miss; triggering Temporal hotel orchestration workflow',
      );

      let orchestrated: OrchestratedHotel[];
      try {
        orchestrated = await orchestrator.orchestrateHotels(city);
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        logger.error({ city, error: message }, 'Temporal hotel orchestration failed');
        throw new UpstreamError(`Failed to orchestrate hotel offers: ${message}`, 502);
      }

      await hotelCache.cacheHotels(city, orchestrated);

      // Perform price-range filtering directly inside Redis via ZRANGEBYSCORE
      const filtered = await hotelCache.getHotelsByPriceRange(city, minPrice, maxPrice);
      const result = toStrictResponse(filtered ?? []);

      logger.info(
        { city, minPrice, maxPrice, count: result.length, cacheHit: false },
        'Served hotel offers after Temporal orchestration and Redis caching',
      );

      res.status(200).json(result);
    } catch (error) {
      next(error);
    }
  });

  return router;
}
