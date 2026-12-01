import { NativeConnection, Worker } from '@temporalio/worker';
import { config } from '../utils/config';
import { logger } from '../utils/logger';
import * as activities from './activities/hotelActivities';

async function connectWithRetry(address: string, maxAttempts = 20, delayMs = 3000): Promise<NativeConnection> {
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      const connection = await NativeConnection.connect({ address });
      logger.info({ address, attempt }, 'Temporal worker connected to Temporal server');
      return connection;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      logger.warn(
        { address, attempt, maxAttempts, error: message },
        'Temporal server not ready yet, retrying...',
      );
      if (attempt === maxAttempts) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error('Exhausted Temporal connection attempts');
}

async function run(): Promise<void> {
  const connection = await connectWithRetry(config.temporalAddress);

  const worker = await Worker.create({
    connection,
    namespace: config.temporalNamespace,
    taskQueue: config.temporalTaskQueue,
    workflowsPath: require.resolve('./workflows/hotelOrchestrationWorkflow'),
    activities,
  });

  logger.info(
    {
      namespace: config.temporalNamespace,
      taskQueue: config.temporalTaskQueue,
    },
    'Temporal worker started and polling task queue',
  );

  const shutdown = (signal: string) => {
    logger.info({ signal }, 'Received shutdown signal, draining Temporal worker...');
    worker.shutdown();
  };

  process.on('SIGINT', () => shutdown('SIGINT'));
  process.on('SIGTERM', () => shutdown('SIGTERM'));

  try {
    await worker.run();
  } finally {
    await connection.close();
    logger.info('Temporal worker connection closed');
  }
}

run().catch((err) => {
  logger.fatal({ err }, 'Temporal worker exited with fatal error');
  process.exit(1);
});
