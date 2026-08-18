import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';
import { config } from '../config';
import { logger } from '../lib/logger';
import { ForbiddenError } from '../lib/errors';

/**
 * Gateway guard middleware — ensures every request was forwarded by Server 1.
 *
 * Validation steps:
 * 1. Checks that required internal headers are present (x-user-id, x-gateway-hmac, x-gateway-timestamp)
 * 2. Rejects requests with timestamps older than GATEWAY_TIMESTAMP_TOLERANCE seconds (replay protection)
 * 3. Verifies the HMAC-SHA256 signature: HMAC(secret, "timestamp:requestId:METHOD:path")
 *
 * If any check fails the request is rejected with 403. This prevents direct
 * access to Server 2 from the public internet — only Server 1 can produce
 * valid signatures because only it knows the shared HMAC secret.
 */
export function gatewayGuard(req: Request, _res: Response, next: NextFunction): void {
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
  const now = Date.now();
  const age = Math.abs(now - requestTime) / 1000;

  if (isNaN(requestTime) || age > config.GATEWAY_TIMESTAMP_TOLERANCE) {
    logger.warn('Gateway guard: request timestamp too old or invalid', {
      requestId,
      timestamp,
      ageSeconds: age,
    });
    throw new ForbiddenError('Request expired or timestamp invalid');
  }

  // ── Step 3: HMAC verification ──
  const payload = `${timestamp}:${requestId}:${req.method}:${req.path}`;
  const expectedSig = crypto
    .createHmac('sha256', config.GATEWAY_HMAC_SECRET)
    .update(payload)
    .digest('hex');

  const expectedHmac = `sha256=${expectedSig}`;

  // Timing-safe comparison to prevent timing attacks
  if (
    hmac.length !== expectedHmac.length ||
    !crypto.timingSafeEqual(Buffer.from(hmac), Buffer.from(expectedHmac))
  ) {
    logger.warn('Gateway guard: HMAC signature mismatch', {
      requestId,
      path: req.path,
    });
    throw new ForbiddenError('Invalid gateway signature');
  }

  next();
}
