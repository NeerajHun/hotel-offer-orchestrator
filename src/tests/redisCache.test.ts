import Redis from 'ioredis';
import { describe, expect, it, vi } from 'vitest';
import { RedisHotelCacheService } from '../services/redis/hotelCacheService';
import { OrchestratedHotel } from '../utils/types';

function createMockRedis() {
  const pipelineCalls: Array<{ method: string; args: unknown[] }> = [];
  const multiMock = {
    del: vi.fn((...args: unknown[]) => {
      pipelineCalls.push({ method: 'del', args });
      return multiMock;
    }),
    set: vi.fn((...args: unknown[]) => {
      pipelineCalls.push({ method: 'set', args });
      return multiMock;
    }),
    zadd: vi.fn((...args: unknown[]) => {
      pipelineCalls.push({ method: 'zadd', args });
      return multiMock;
    }),
    expire: vi.fn((...args: unknown[]) => {
      pipelineCalls.push({ method: 'expire', args });
      return multiMock;
    }),
    exec: vi.fn(async () => []),
  };

  const redisMock = {
    exists: vi.fn(async () => 0),
    zrangebyscore: vi.fn(async () => [] as string[]),
    scan: vi.fn(async () => ['0', [] as string[]]),
    del: vi.fn(async () => 0),
    multi: vi.fn(() => multiMock),
  };

  return {
    redis: redisMock as unknown as Redis,
    redisMock,
    multiMock,
    pipelineCalls,
  };
}

describe('RedisHotelCacheService', () => {
  it('stores deduplicated hotels in a Redis Sorted Set with price as score and TTL', async () => {
    const { redis, multiMock } = createMockRedis();
    const service = new RedisHotelCacheService(redis, 300);

    const hotels: OrchestratedHotel[] = [
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ];

    await service.cacheHotels('Delhi', hotels);

    expect(multiMock.del).toHaveBeenCalledWith('hotels:city:delhi', 'hotels:empty:delhi');
    expect(multiMock.zadd).toHaveBeenCalledWith(
      'hotels:city:delhi',
      5340,
      JSON.stringify(hotels[0]),
      5900,
      JSON.stringify(hotels[1]),
    );
    expect(multiMock.expire).toHaveBeenCalledWith('hotels:city:delhi', 300);
    expect(multiMock.exec).toHaveBeenCalledTimes(1);
  });

  it('uses ZRANGEBYSCORE with -inf / +inf defaults and numeric bounds', async () => {
    const { redis, redisMock } = createMockRedis();
    const service = new RedisHotelCacheService(redis, 300);

    redisMock.exists.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    const sampleHotel: OrchestratedHotel = {
      name: 'Holtin',
      price: 5340,
      supplier: 'Supplier B',
      commissionPct: 20,
    };
    redisMock.zrangebyscore.mockResolvedValueOnce([JSON.stringify(sampleHotel)]);

    const result = await service.getHotelsByPriceRange('delhi', 5000, 6000);
    expect(redisMock.zrangebyscore).toHaveBeenCalledWith('hotels:city:delhi', '5000', '6000');
    expect(result).toEqual([sampleHotel]);

    redisMock.exists.mockResolvedValueOnce(1).mockResolvedValueOnce(0);
    redisMock.zrangebyscore.mockResolvedValueOnce([]);
    await service.getHotelsByPriceRange('delhi');
    expect(redisMock.zrangebyscore).toHaveBeenCalledWith('hotels:city:delhi', '-inf', '+inf');
  });

  it('returns null on cache miss and [] when empty sentinel exists', async () => {
    const { redis, redisMock } = createMockRedis();
    const service = new RedisHotelCacheService(redis, 300);

    redisMock.exists.mockResolvedValueOnce(0).mockResolvedValueOnce(0);
    expect(await service.getHotelsByPriceRange('unknown')).toBeNull();

    redisMock.exists.mockResolvedValueOnce(0).mockResolvedValueOnce(1);
    expect(await service.getHotelsByPriceRange('unknown')).toEqual([]);
  });
});
