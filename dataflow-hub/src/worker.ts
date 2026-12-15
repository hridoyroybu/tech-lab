import { Worker } from 'bullmq';
import { config } from './config';
import { logger } from './lib/logger';
import { createRedisClient } from './lib/redis';
import { pool } from './db/pool';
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

worker.on('stalled', (jobId) => {
  // A previous worker died mid-job; BullMQ re-queues it and the processor is
  // safe to run again (see job.processor.ts).
  logger.warn('Job stalled and will be re-processed', { jobId });
});

/**
 * Graceful shutdown: worker.close() stops taking new jobs and waits for the
 * jobs currently running to finish (compose gives it stop_grace_period: 30s).
 * Anything still running when Docker kills the process is picked up again
 * by stalled-job recovery.
 */
let shuttingDown = false;
const shutdown = async (signal: string) => {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — finishing active jobs before exit`);
  try {
    await worker.close();
    await connection.quit().catch(() => undefined);
    await pool.end();
    logger.info('Worker shutdown complete');
    process.exit(0);
  } catch (err) {
    logger.error('Error during worker shutdown', { error: String(err) });
    process.exit(1);
  }
};

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));
