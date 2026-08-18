import { Queue } from 'bullmq';
import { createRedisClient } from '../lib/redis';

export const QUEUE_NAME = 'csv-processing';

// Create a dedicated Redis connection for the queue producer
const connection = createRedisClient('BullMQ Queue');

export const csvQueue = new Queue(QUEUE_NAME, {
  connection: connection as any,
  defaultJobOptions: {
    attempts: 3,
    backoff: {
      type: 'exponential',
      delay: 5000,
    },
    removeOnComplete: 100, // Keep last 100 completed jobs
    removeOnFail: 500,     // Keep last 500 failed jobs
  },
});
