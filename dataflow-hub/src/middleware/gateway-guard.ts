import { Request, Response, NextFunction } from 'express';
import { config } from '../config';
import { logger } from '../lib/logger';
import { AppError, ForbiddenError } from '../lib/errors';
import { getRedisClient } from '../lib/redis';
import { signGatewayRequest, signaturesMatch } from '../lib/gateway-signature';

const NONCE_CHECK_TIMEOUT_MS = 1000;

/**
 * Remembers a request id for the timestamp tolerance window. Returns false
 * if it was already seen (replay). Uses Redis so it works across API replicas.
 */
async function claimRequestId(requestId: string): Promise<boolean> {
  const ttlSeconds = Math.max(config.GATEWAY_TIMESTAMP_TOLERANCE * 2, 10);
  const claim = getRedisClient().set(`gw:nonce:${requestId}`, '1', 'EX', ttlSeconds, 'NX');
  // ioredis queues commands while Redis is down; don't hang the request.
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('nonce check timed out')), NONCE_CHECK_TIMEOUT_MS).unref(),
  );
  const result = await Promise.race([claim, timeout]);
  return result === 'OK';
}

/**
 * Gateway guard middleware — ensures every request was forwarded by Server 1.
 *
 * Validation steps:
 * 1. Required internal headers are present (x-user-id, x-gateway-hmac,
 *    x-gateway-timestamp, x-request-id).
 * 2. Timestamp is within GATEWAY_TIMESTAMP_TOLERANCE seconds.
 * 3. HMAC-SHA256 v2 signature matches (see lib/gateway-signature.ts): covers
 *    method, path + query, identity headers and content length.
 * 4. The request id has not been seen before (replay protection).
 *
 * Any failure → 403 (or 503 if the replay store is unreachable — failing
 * closed, because accepting would disable replay protection).
 */
export async function gatewayGuard(req: Request, _res: Response, next: NextFunction): Promise<void> {
  try {
    const userId    = req.headers['x-user-id'] as string | undefined;
    const hmac      = req.headers['x-gateway-hmac'] as string | undefined;
    const timestamp = req.headers['x-gateway-timestamp'] as string | undefined;
    const requestId = req.headers['x-request-id'] as string | undefined;

    // ── Step 1: required headers ──
    if (!userId || !hmac || !timestamp || !requestId) {
      logger.warn('Gateway guard: missing required internal headers', {
        requestId: requestId ?? 'unknown',
        hasUserId: !!userId,
        hasHmac: !!hmac,
        hasTimestamp: !!timestamp,
      });
      throw new ForbiddenError('Direct access denied — requests must be routed through the API gateway');
    }

    // ── Step 2: timestamp freshness ──
    const requestTime = new Date(timestamp).getTime();
    const ageSeconds = Math.abs(Date.now() - requestTime) / 1000;
    if (isNaN(requestTime) || ageSeconds > config.GATEWAY_TIMESTAMP_TOLERANCE) {
      logger.warn('Gateway guard: request timestamp too old or invalid', { requestId, timestamp, ageSeconds });
      throw new ForbiddenError('Request expired or timestamp invalid');
    }

    // ── Step 3: HMAC verification ──
    const expected = signGatewayRequest(config.GATEWAY_HMAC_SECRET, {
      timestamp,
      requestId,
      method: req.method,
      pathWithQuery: req.originalUrl,
      userId,
      email: (req.headers['x-user-email'] as string | undefined) ?? '',
      role: (req.headers['x-user-role'] as string | undefined) ?? '',
      contentLength: (req.headers['content-length'] as string | undefined) ?? '',
    });
    if (!signaturesMatch(hmac, expected)) {
      logger.warn('Gateway guard: HMAC signature mismatch', { requestId, path: req.path });
      throw new ForbiddenError('Invalid gateway signature');
    }

    // ── Step 4: replay protection ──
    let fresh: boolean;
    try {
      fresh = await claimRequestId(requestId);
    } catch (err) {
      logger.error('Gateway guard: replay store unavailable', { requestId, error: String(err) });
      throw new AppError('Service temporarily unavailable', 503, 'SERVICE_UNAVAILABLE');
    }
    if (!fresh) {
      logger.warn('Gateway guard: replayed request id rejected', { requestId });
      throw new ForbiddenError('Request id already used');
    }

    next();
  } catch (err) {
    next(err);
  }
}
