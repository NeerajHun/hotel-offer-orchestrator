import dotenv from 'dotenv';

dotenv.config();

export interface AppConfig {
  port: number;
  nodeEnv: string;
  logLevel: string;
  redisHost: string;
  redisPort: number;
  redisPassword?: string;
  redisTtlSeconds: number;
  temporalAddress: string;
  temporalNamespace: string;
  temporalTaskQueue: string;
  supplierBaseUrl: string;
  supplierTimeoutMs: number;
  supplierADown: boolean;
  supplierBDown: boolean;
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

export const config: AppConfig = {
  port: parsePositiveInt(process.env.PORT, 3000),
  nodeEnv: process.env.NODE_ENV || 'development',
  logLevel: process.env.LOG_LEVEL || 'info',
  redisHost: process.env.REDIS_HOST || 'localhost',
  redisPort: parsePositiveInt(process.env.REDIS_PORT, 6379),
  redisPassword: process.env.REDIS_PASSWORD || undefined,
  redisTtlSeconds: parsePositiveInt(process.env.REDIS_TTL_SECONDS, 300),
  temporalAddress: process.env.TEMPORAL_ADDRESS || 'localhost:7233',
  temporalNamespace: process.env.TEMPORAL_NAMESPACE || 'default',
  temporalTaskQueue: process.env.TEMPORAL_TASK_QUEUE || 'hotel-offer-queue',
  supplierBaseUrl: (process.env.SUPPLIER_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  supplierTimeoutMs: parsePositiveInt(process.env.SUPPLIER_TIMEOUT_MS, 5000),
  supplierADown: process.env.SUPPLIER_A_DOWN === 'true',
  supplierBDown: process.env.SUPPLIER_B_DOWN === 'true',
};
