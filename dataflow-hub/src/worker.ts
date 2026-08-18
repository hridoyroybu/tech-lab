import { Worker } from 'bullmq';
import { config } from './config';
import { logger } from './lib/logger';
import { createRedisClient } from './lib/redis';
import { QUEUE_NAME } from './queue/queue';
import jobProcessor from './queue/job.processor';

logger.info('Starting DataFlowHub Worker Process...');

const connection = createRedisClient('BullMQ Worker');

const worker = new Worker(
  QUEUE_NAME,
  jobProcessor,
  {
    connection: connection as any,
    concurrency: config.WORKER_CONCURRENCY,
  }
);

worker.on('ready', () => {
  logger.info(`Worker ready and listening to '${QUEUE_NAME}' queue`);
});

worker.on('error', (err) => {
  logger.error(`Worker error`, { error: err.message });
});

// Graceful shutdown
const shutdown = async () => {
  logger.info('Shutting down worker...');
  await worker.close();
  connection.disconnect();
  process.exit(0);
};

process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
