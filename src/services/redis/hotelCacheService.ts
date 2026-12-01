import Redis from 'ioredis';
import { config } from '../../utils/config';
import { logger } from '../../utils/logger';
import { OrchestratedHotel } from '../../utils/types';

export interface HotelCache {
  getHotelsByPriceRange(
    city: string,
    minPrice?: number,
    maxPrice?: number,
  ): Promise<OrchestratedHotel[] | null>;
  cacheHotels(city: string, hotels: OrchestratedHotel[]): Promise<void>;
  invalidateAll(): Promise<void>;
}

const CITY_SET_PREFIX = 'hotels:city:';
const EMPTY_MARKER_PREFIX = 'hotels:empty:';

export class RedisHotelCacheService implements HotelCache {
  private readonly redis: Redis;
  private readonly ttlSeconds: number;

  constructor(redis: Redis, ttlSeconds = config.redisTtlSeconds) {
    this.redis = redis;
    this.ttlSeconds = ttlSeconds;
  }

  private getSortedSetKey(city: string): string {
    return `${CITY_SET_PREFIX}${city.trim().toLowerCase()}`;
  }

  private getEmptyMarkerKey(city: string): string {
    return `${EMPTY_MARKER_PREFIX}${city.trim().toLowerCase()}`;
  }

  public async getHotelsByPriceRange(
    city: string,
    minPrice?: number,
    maxPrice?: number,
  ): Promise<OrchestratedHotel[] | null> {
    const sortedSetKey = this.getSortedSetKey(city);
    const emptyKey = this.getEmptyMarkerKey(city);

    const [hasSet, hasEmpty] = await Promise.all([
      this.redis.exists(sortedSetKey),
      this.redis.exists(emptyKey),
    ]);

    if (hasSet === 0 && hasEmpty === 0) {
      return null;
    }

    if (hasEmpty > 0 && hasSet === 0) {
      return [];
    }

    const minScore = minPrice !== undefined ? String(minPrice) : '-inf';
    const maxScore = maxPrice !== undefined ? String(maxPrice) : '+inf';

    const members = await this.redis.zrangebyscore(sortedSetKey, minScore, maxScore);
    return members.map((member) => JSON.parse(member) as OrchestratedHotel);
  }

  public async cacheHotels(city: string, hotels: OrchestratedHotel[]): Promise<void> {
    const sortedSetKey = this.getSortedSetKey(city);
    const emptyKey = this.getEmptyMarkerKey(city);

    const pipeline = this.redis.multi();
    pipeline.del(sortedSetKey, emptyKey);

    if (hotels.length === 0) {
      pipeline.set(emptyKey, '1', 'EX', this.ttlSeconds);
    } else {
      const zaddArgs: (string | number)[] = [];
      for (const hotel of hotels) {
        zaddArgs.push(hotel.price, JSON.stringify(hotel));
      }
      pipeline.zadd(sortedSetKey, ...zaddArgs);
      pipeline.expire(sortedSetKey, this.ttlSeconds);
    }

    await pipeline.exec();
    logger.debug(
      { city: city.trim().toLowerCase(), count: hotels.length, ttlSeconds: this.ttlSeconds },
      'Cached deduplicated hotel offers in Redis Sorted Set',
    );
  }

  public async invalidateAll(): Promise<void> {
    const patterns = [`${CITY_SET_PREFIX}*`, `${EMPTY_MARKER_PREFIX}*`];
    const keysToDelete: string[] = [];

    for (const pattern of patterns) {
      let cursor = '0';
      do {
        const [nextCursor, keys] = await this.redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
        cursor = nextCursor;
        if (keys.length > 0) {
          keysToDelete.push(...keys);
        }
      } while (cursor !== '0');
    }

    if (keysToDelete.length > 0) {
      await this.redis.del(...keysToDelete);
      logger.info({ deletedCount: keysToDelete.length }, 'Invalidated hotel cache keys in Redis');
    }
  }
}
