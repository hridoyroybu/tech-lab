import Redis from 'ioredis';
import { logger } from './logger';

const REDIS_URL = process.env['REDIS_URL'] ?? 'redis://localhost:6379';

/**
 * Build an ioredis client tuned for this app: keeps commands queued while
 * disconnected (so a fresh subscriber.subscribe() works before the socket is
 * up), disables per-command retry limits, and retries the connection itself
 * every 10s with a single warning instead of spamming the console.
 */
function makeClient(label: string): Redis {
  let warnedOnce = false;

  const client = new Redis(REDIS_URL, {
    // Queue commands until connected — required for subscriber.subscribe()
    enableOfflineQueue: true,
    // Don't throw on individual command timeouts
    maxRetriesPerRequest: null,
    // Retry every 10 s, log only on the first failure
    retryStrategy(times: number) {
      if (times === 1) {
        logger.warn(
          `[${label}] Redis not reachable at ${REDIS_URL} — ` +
          `start Redis to enable caching/pub-sub features. Retrying every 10 s…`,
        );
        warnedOnce = true;
      }
      return 10_000; // ms before next retry
    },
  });

  client.on('error', (err: Error) => {
    // Suppress repeated ECONNREFUSED noise after the first warning
    if (!warnedOnce || !err.message.includes('ECONNREFUSED')) {
      logger.warn(`[${label}] error:`, err.message);
    }
  });

  client.on('connect', () => {
    warnedOnce = false; // reset so a future disconnect is reported
    logger.info(`[${label}] connected to Redis`);
  });

  return client;
}

let _client: Redis | null = null;
let _subscriber: Redis | null = null;

/** General-use client (publish, GET, SET, …) */
export function getRedisClient(): Redis {
  if (!_client) _client = makeClient('Redis');
  return _client;
}

/** Dedicated subscriber client — a subscribed connection can't send commands */
export function getRedisSubscriber(): Redis {
  if (!_subscriber) _subscriber = makeClient('Redis sub');
  return _subscriber;
}
