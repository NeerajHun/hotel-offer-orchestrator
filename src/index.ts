import { createApp } from './app';
import { RedisHotelCacheService } from './services/redis/hotelCacheService';
import { createRedisClient } from './services/redis/redisClient';
import { TemporalClientService } from './temporal/client';
import { config } from './utils/config';
import { logger } from './utils/logger';

async function bootstrap(): Promise<void> {
  const redis = createRedisClient();
  try {
    await redis.connect();
  } catch (error) {
    logger.warn({ err: error }, 'Initial Redis connection failed; ioredis will retry in background');
  }

  const hotelCache = new RedisHotelCacheService(redis, config.redisTtlSeconds);
  const orchestrator = new TemporalClientService();

  const app = createApp({
    redis,
    hotelCache,
    orchestrator,
  });

  const server = app.listen(config.port, () => {
    logger.info(
      {
        port: config.port,
        env: config.nodeEnv,
        temporalAddress: config.temporalAddress,
        redisHost: config.redisHost,
      },
      'Hotel Offer Orchestrator API server listening',
    );
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down API server...');
    server.close(async () => {
      try {
        await orchestrator.close();
        await redis.quit();
        logger.info('Graceful shutdown complete');
        process.exit(0);
      } catch (err) {
        logger.error({ err }, 'Error during shutdown');
        process.exit(1);
      }
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

bootstrap().catch((err) => {
  logger.fatal({ err }, 'Failed to start API server');
  process.exit(1);
});
