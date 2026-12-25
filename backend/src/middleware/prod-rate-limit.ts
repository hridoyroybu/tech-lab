import { Request, Response, NextFunction } from 'express';
import type Redis from 'ioredis';
import { getRedisClient } from '../lib/redis';
import { logger } from '../lib/logger';

/**
 * Atomic token bucket, evaluated entirely inside Redis.
 *
 * KEYS[1] = bucket key
 * ARGV[1] = capacity (max burst)
 * ARGV[2] = refill rate in tokens per millisecond
 * ARGV[3] = cost of this request (tokens)
 *
 * Returns { allowed (0|1), remaining tokens (floored), retry-after ms, ms until full }.
 *
 * Why a script: the previous version used a pipeline (not a transaction) and
 * added the request before checking the count, so concurrent requests could
 * all pass the check. A Lua script runs atomically — no other command
 * interleaves — so the limit holds under any concurrency, across any number
 * of gateway replicas. Time comes from Redis (TIME), so gateway clocks don't
 * need to agree.
 */
const TOKEN_BUCKET_LUA = `
local capacity = tonumber(ARGV[1])
local rate     = tonumber(ARGV[2])
local cost     = tonumber(ARGV[3])

local t   = redis.call('TIME')
local now = tonumber(t[1]) * 1000 + math.floor(tonumber(t[2]) / 1000)

local state  = redis.call('HMGET', KEYS[1], 'tokens', 'ts')
local tokens = tonumber(state[1])
local ts     = tonumber(state[2])
if tokens == nil then
  tokens = capacity
  ts = now
end

tokens = math.min(capacity, tokens + math.max(0, now - ts) * rate)

local allowed = 0
local retry_ms = 0
if tokens >= cost then
  tokens = tokens - cost
  allowed = 1
else
  retry_ms = math.ceil((cost - tokens) / rate)
end

redis.call('HSET', KEYS[1], 'tokens', tostring(tokens), 'ts', now)
local full_ms = math.ceil((capacity - tokens) / rate)
redis.call('PEXPIRE', KEYS[1], full_ms + 1000)

return { allowed, math.floor(tokens), retry_ms, full_ms }
`;

type TokenBucketRedis = Redis & {
  prodTokenBucket(key: string, capacity: number, ratePerMs: number, cost: number): Promise<[number, number, number, number]>;
};

let scriptDefined = false;
function redisWithScript(): TokenBucketRedis {
  const redis = getRedisClient() as TokenBucketRedis;
  if (!scriptDefined) {
    // defineCommand uses EVALSHA with automatic fallback to EVAL.
    redis.defineCommand('prodTokenBucket', { numberOfKeys: 1, lua: TOKEN_BUCKET_LUA });
    scriptDefined = true;
  }
  return redis;
}

/** The shared Redis client queues commands while disconnected; never let that stall a request. */
const REDIS_TIMEOUT_MS = 500;

function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    work,
    new Promise<never>((_, reject) =>
      setTimeout(() => reject(new Error(`rate limiter timed out after ${ms}ms`)), ms).unref(),
    ),
  ]);
}

export interface ProdRateLimitOptions {
  /**
   * What to do when Redis is unavailable. `true` (default) lets the request
   * through — appropriate for this learning app where Redis may be stopped.
   * `false` rejects with 503, which is what you'd want for an expensive or
   * abuse-prone endpoint.
   */
  failOpen?: boolean;
  /** Bucket namespace, so different route groups don't share a budget. Default "prod". */
  name?: string;
}

/**
 * Per-user rate limit for /prod (DataFlowHub) endpoints: `maxRequests` per
 * `windowSeconds`, with bursts up to `maxRequests`.
 *
 * Sets the IETF draft headers RateLimit-Limit / RateLimit-Remaining /
 * RateLimit-Reset on every response, and an exact Retry-After on 429.
 */
export function prodRateLimit(maxRequests: number, windowSeconds: number, options: ProdRateLimitOptions = {}) {
  const failOpen = options.failOpen ?? true;
  const ratePerMs = maxRequests / (windowSeconds * 1000);

  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.sub as string | undefined;
    if (!userId) {
      // Should not happen — verifyToken runs before this
      next();
      return;
    }

    try {
      const [allowed, remaining, retryMs, fullMs] = await withTimeout(
        redisWithScript().prodTokenBucket(`ratelimit:${options.name ?? 'prod'}:${userId}`, maxRequests, ratePerMs, 1),
        REDIS_TIMEOUT_MS,
      );

      res.set('RateLimit-Limit', String(maxRequests));
      res.set('RateLimit-Remaining', String(remaining));
      res.set('RateLimit-Reset', String(Math.ceil(fullMs / 1000)));

      if (allowed !== 1) {
        const retryAfter = Math.max(1, Math.ceil(retryMs / 1000));
        res.set('Retry-After', String(retryAfter));
        res.status(429).json({
          error: {
            code: 'RATE_LIMIT_EXCEEDED',
            message: `Too many requests. Limit: ${maxRequests} per ${windowSeconds}s`,
            retryAfter,
          },
        });
        return;
      }

      next();
    } catch (err) {
      if (failOpen) {
        logger.warn('[prod-rate-limit] Redis unavailable, allowing request:', (err as Error).message);
        next();
        return;
      }
      res.set('Retry-After', '5');
      res.status(503).json({
        error: { code: 'RATE_LIMITER_UNAVAILABLE', message: 'Rate limiter unavailable, try again shortly' },
      });
    }
  };
}
