import { Queue } from 'bullmq';
import type Redis from 'ioredis';
import { createRedisClient } from '../lib/redis';

export const QUEUE_NAME = 'csv-processing';

let queue: Queue | null = null;
let connection: Redis | null = null;

/**
 * Producer-side queue, created on first use so processes that never enqueue
 * (and tests) don't open a Redis connection.
 */
export function getCsvQueue(): Queue {
  if (!queue) {
    connection = createRedisClient('BullMQ Queue');
    queue = new Queue(QUEUE_NAME, {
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
  }
  return queue;
}

/** Close the queue and its connection if they were ever opened. */
export async function closeQueue(): Promise<void> {
  if (queue) {
    await queue.close();
    queue = null;
  }
  if (connection) {
    await connection.quit().catch(() => undefined);
    connection = null;
  }
}
