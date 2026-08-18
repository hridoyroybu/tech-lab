import { QueueEvents } from 'bullmq';
import { QUEUE_NAME } from './queue';
import { createRedisClient } from '../lib/redis';
import { logger } from '../lib/logger';

// Create a dedicated Redis connection for listening to events
const connection = createRedisClient('BullMQ Events');

export const queueEvents = new QueueEvents(QUEUE_NAME, { connection: connection as any });

export function setupQueueEvents() {
  queueEvents.on('waiting', ({ jobId }) => {
    logger.debug(`Job ${jobId} is waiting`);
  });

  queueEvents.on('active', ({ jobId }) => {
    logger.debug(`Job ${jobId} is active`);
  });

  queueEvents.on('completed', ({ jobId, returnvalue }) => {
    logger.info(`Job ${jobId} has completed`, { returnvalue });
  });

  queueEvents.on('failed', ({ jobId, failedReason }) => {
    logger.error(`Job ${jobId} has failed`, { reason: failedReason });
  });
}
