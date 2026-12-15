import Redis from 'ioredis';
import { config } from '../config';
import { logger } from './logger';

export function createRedisClient(label: string): Redis {
  const client = new Redis(config.REDIS_URL, {
    maxRetriesPerRequest: null, // Required by BullMQ
    enableReadyCheck: false,
    retryStrategy(times: number) {
      if (times === 1) {
        logger.warn(`[${label}] Redis not reachable at ${config.REDIS_URL} - retrying...`);
      }
      return Math.min(times * 1000, 10000); // Exponential backoff up to 10s
    },
  });

  client.on('error', (err: Error) => {
    // Only log if it's not a standard connection refused
    if (!err.message.includes('ECONNREFUSED')) {
      logger.error(`[${label}] Redis error: ${err.message}`);
    }
  });

  client.on('connect', () => {
    logger.info(`[${label}] Connected to Redis`);
  });

  return client;
}

// Singletons for the API process
let defaultClient: Redis | null = null;
let subscriberClient: Redis | null = null;

export function getRedisClient(): Redis {
  if (!defaultClient) defaultClient = createRedisClient('Redis Default');
  return defaultClient;
}

export function getRedisSubscriber(): Redis {
  if (!subscriberClient) subscriberClient = createRedisClient('Redis Sub');
  return subscriberClient;
}

/** Close any singleton clients that were opened (graceful shutdown). */
export async function closeRedisClients(): Promise<void> {
  const clients = [defaultClient, subscriberClient].filter((c): c is Redis => c !== null);
  defaultClient = null;
  subscriberClient = null;
  await Promise.all(clients.map(c => c.quit().catch(() => undefined)));
}
