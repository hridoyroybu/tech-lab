import { Request, Response, NextFunction } from 'express';
import { getRedisClient } from '../lib/redis';

/**
 * Redis-based sliding window rate limiter for /prod endpoints.
 *
 * Uses a sorted set per user where each member is a request timestamp.
 * On each request we:
 *   1. Remove entries older than the window
 *   2. Count remaining entries
 *   3. If under the limit, add the current timestamp
 *   4. If over, reject with 429 + Retry-After header
 *
 * Why sorted sets instead of simple INCR/EXPIRE?
 * - Sliding window gives a smoother rate limit than fixed windows
 * - No "burst at window boundary" problem
 * - Can inspect the actual request distribution for debugging
 *
 * Falls back to allowing requests if Redis is unavailable — rate limiting
 * should degrade gracefully, not block legitimate traffic.
 */
export function prodRateLimit(maxRequests: number, windowSeconds: number) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const userId = req.user?.sub as string;
    if (!userId) {
      // Should not happen — verifyToken runs before this
      next();
      return;
    }

    const redis = getRedisClient();
    const key = `ratelimit:prod:${userId}`;
    const now = Date.now();
    const windowStart = now - windowSeconds * 1000;

    try {
      // Pipeline for atomicity
      const pipeline = redis.pipeline();
      pipeline.zremrangebyscore(key, 0, windowStart);  // Remove old entries
      pipeline.zcard(key);                              // Count remaining
      pipeline.zadd(key, now, `${now}:${Math.random()}`); // Add current (unique member)
      pipeline.expire(key, windowSeconds);              // Auto-cleanup

      const results = await pipeline.exec();
      if (!results) {
        next();
        return;
      }

      const currentCount = results[1]?.[1] as number;

      if (currentCount >= maxRequests) {
        // Over limit — remove the entry we just added
        await redis.zremrangebyscore(key, now, now);

        const retryAfter = Math.ceil(windowSeconds / 2); // Conservative estimate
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
      // Redis unavailable — degrade gracefully, allow request
      console.warn('[prod-rate-limit] Redis error, allowing request:', (err as Error).message);
      next();
    }
  };
}
