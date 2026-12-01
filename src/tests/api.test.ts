import { Express } from 'express';
import http from 'http';
import { Socket } from 'net';
import { PassThrough, Writable } from 'stream';
import Redis from 'ioredis';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../app';
import { HotelCache } from '../services/redis/hotelCacheService';
import { resetSupplierStatuses } from '../suppliers/supplierState';
import { TemporalOrchestrator } from '../temporal/client';
import { OrchestratedHotel, SupplierKey } from '../utils/types';

class InMemoryHotelCache implements HotelCache {
  private store = new Map<string, OrchestratedHotel[]>();

  async getHotelsByPriceRange(
    city: string,
    minPrice?: number,
    maxPrice?: number,
  ): Promise<OrchestratedHotel[] | null> {
    const key = city.trim().toLowerCase();
    const list = this.store.get(key);
    if (!list) return null;
    return list.filter((h) => {
      if (minPrice !== undefined && h.price < minPrice) return false;
      if (maxPrice !== undefined && h.price > maxPrice) return false;
      return true;
    });
  }

  async cacheHotels(city: string, hotels: OrchestratedHotel[]): Promise<void> {
    this.store.set(city.trim().toLowerCase(), [...hotels]);
  }

  async invalidateAll(): Promise<void> {
    this.store.clear();
  }
}

interface MockResponse {
  status: number;
  json<T = unknown>(): T;
}

async function dispatchRequest(
  app: Express,
  method: string,
  url: string,
  body?: Record<string, unknown>,
): Promise<MockResponse> {
  return new Promise((resolve, reject) => {
    const reqSocket = new PassThrough() as unknown as Socket;
    (reqSocket as unknown as { remoteAddress: string }).remoteAddress = '127.0.0.1';

    const req = new http.IncomingMessage(reqSocket);
    req.method = method;
    req.url = url;
    req.headers = {};

    let rawBody = '';
    if (body !== undefined) {
      rawBody = JSON.stringify(body);
      req.headers['content-type'] = 'application/json';
      req.headers['content-length'] = String(Buffer.byteLength(rawBody));
    }

    const chunks: Buffer[] = [];
    const resSocket = new Writable({
      write(chunk, _encoding, callback) {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
        callback();
      },
    }) as unknown as Socket;

    const res = new http.ServerResponse(req);
    res.assignSocket(resSocket);

    res.on('finish', () => {
      const rawText = Buffer.concat(chunks).toString('utf8');
      const headerSplit = rawText.indexOf('\r\n\r\n');
      const bodyText = headerSplit >= 0 ? rawText.slice(headerSplit + 4) : rawText;

      resolve({
        status: res.statusCode,
        json<T = unknown>() {
          return JSON.parse(bodyText) as T;
        },
      });
    });

    res.on('error', reject);
    app(req, res);

    process.nextTick(() => {
      if (rawBody) {
        req.push(rawBody);
      }
      req.push(null);
    });
  });
}

describe('Express API Integration', () => {
  let app: Express;
  let hotelCache: InMemoryHotelCache;
  let orchestratorMock: TemporalOrchestrator;
  let redisMock: Redis;
  let probeFailure: SupplierKey | null = null;

  beforeEach(() => {
    resetSupplierStatuses();
    probeFailure = null;
    hotelCache = new InMemoryHotelCache();

    orchestratorMock = {
      orchestrateHotels: vi.fn(async (city: string) => {
        if (city === 'unknown') return [];
        return [
          { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
          { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
          { name: 'Taj Palace', price: 8100, supplier: 'Supplier B', commissionPct: 18 },
        ];
      }),
      checkHealth: vi.fn(async () => undefined),
      close: vi.fn(async () => undefined),
    };

    redisMock = {
      ping: vi.fn(async () => 'PONG'),
    } as unknown as Redis;

    app = createApp({
      redis: redisMock,
      hotelCache,
      orchestrator: orchestratorMock,
      probeSupplier: async (supplier) => {
        if (probeFailure === supplier) {
          throw new Error(`${supplier} down`);
        }
      },
    });
  });

  it('serves mock supplier endpoints with case-insensitive city filter and outage simulation', async () => {
    const resA = await dispatchRequest(app, 'GET', '/supplierA/hotels?city=DELHI');
    expect(resA.status).toBe(200);
    const hotelsA = resA.json<Array<{ city: string }>>();
    expect(hotelsA.length).toBeGreaterThan(0);
    expect(hotelsA.every((h) => h.city === 'delhi')).toBe(true);

    const toggleDown = await dispatchRequest(app, 'POST', '/mock/supplier/supplierA/status', {
      down: true,
    });
    expect(toggleDown.status).toBe(200);

    const resADown = await dispatchRequest(app, 'GET', '/supplierA/hotels?city=delhi');
    expect(resADown.status).toBe(503);

    const resBUp = await dispatchRequest(app, 'GET', '/supplierB/hotels?city=delhi');
    expect(resBUp.status).toBe(200);
  });

  it('orchestrates on cache miss, caches results, and serves price-filtered queries', async () => {
    const first = await dispatchRequest(app, 'GET', '/api/hotels?city=delhi');
    expect(first.status).toBe(200);
    expect(first.json()).toHaveLength(3);
    expect(orchestratorMock.orchestrateHotels).toHaveBeenCalledTimes(1);

    const second = await dispatchRequest(
      app,
      'GET',
      '/api/hotels?city=delhi&minPrice=5000&maxPrice=6000',
    );
    expect(second.status).toBe(200);
    expect(second.json()).toEqual([
      { name: 'Holtin', price: 5340, supplier: 'Supplier B', commissionPct: 20 },
      { name: 'Radison', price: 5900, supplier: 'Supplier A', commissionPct: 13 },
    ]);
    // Cache hit; Temporal should not be called a second time
    expect(orchestratorMock.orchestrateHotels).toHaveBeenCalledTimes(1);
  });

  it('returns 400 on invalid query parameters', async () => {
    const missingCity = await dispatchRequest(app, 'GET', '/api/hotels');
    expect(missingCity.status).toBe(400);

    const badRange = await dispatchRequest(
      app,
      'GET',
      '/api/hotels?city=delhi&minPrice=7000&maxPrice=5000',
    );
    expect(badRange.status).toBe(400);
  });

  it('returns 200 on /health when healthy and 503 when a supplier is down', async () => {
    const healthy = await dispatchRequest(app, 'GET', '/health');
    expect(healthy.status).toBe(200);
    expect(healthy.json<{ status: string }>().status).toBe('ok');

    probeFailure = 'supplierA';
    const degraded = await dispatchRequest(app, 'GET', '/health');
    expect(degraded.status).toBe(503);
    const degradedJson = degraded.json<{
      status: string;
      components: { supplierA: { status: string } };
    }>();
    expect(degradedJson.status).toBe('degraded');
    expect(degradedJson.components.supplierA.status).toBe('down');
  });
});
