import Redis from 'ioredis';
import { config } from '../../utils/config';
import { logger } from '../../utils/logger';

export function createRedisClient(): Redis {
  const client = new Redis({
    host: config.redisHost,
    port: config.redisPort,
    password: config.redisPassword,
    lazyConnect: true,
    maxRetriesPerRequest: 2,
    retryStrategy(times: number): number | null {
      if (times > 10) {
        return null;
      }
      return Math.min(times * 200, 2000);
    },
  });

  client.on('connect', () => {
    logger.info({ host: config.redisHost, port: config.redisPort }, 'Redis client connected');
  });

  client.on('error', (err: Error) => {
    logger.error({ err }, 'Redis client error');
  });

  return client;
}
