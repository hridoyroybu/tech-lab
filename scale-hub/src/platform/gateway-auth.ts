import type { NextFunction, Request, Response } from 'express';
import { config } from '../config';
import { HttpError, unavailable } from '../lib/errors';
import { logger } from '../lib/logger';
import { signGatewayRequest, signaturesMatch } from '../lib/gateway-signature';
import { catalog } from './db';

export interface Identity { userId: string; email: string; role: string }

type Headers = Record<string, string | string[] | undefined>;
const h = (headers: Headers, name: string) => {
  const v = headers[name];
  return typeof v === 'string' ? v : undefined;
};

/**
 * Pure part of the gateway check (no I/O): headers present, timestamp fresh,
 * HMAC v2 signature valid. Returns the caller's identity, null if the request
 * carries no gateway headers at all, or throws 403.
 */
export function verifyGatewayHeaders(
  headers: Headers, method: string, pathWithQuery: string, secret: string, toleranceS: number, now = Date.now(),
): (Identity & { requestId: string }) | null {
  const hmac = h(headers, 'x-gateway-hmac');
  if (!hmac) return null;
  const timestamp = h(headers, 'x-gateway-timestamp');
  const requestId = h(headers, 'x-request-id');
  const userId = h(headers, 'x-user-id');
  if (!timestamp || !requestId || !userId) throw new HttpError(403, 'GATEWAY_HEADERS_MISSING', 'Incomplete gateway headers');
  const t = Date.parse(timestamp);
  if (Number.isNaN(t) || Math.abs(now - t) > toleranceS * 1000) throw new HttpError(403, 'GATEWAY_EXPIRED', 'Request expired or timestamp invalid');
  const email = h(headers, 'x-user-email') ?? '';
  const role = h(headers, 'x-user-role') ?? '';
  const expected = signGatewayRequest(secret, {
    timestamp, requestId, method, pathWithQuery, userId, email, role,
    contentLength: h(headers, 'content-length') ?? '',
  });
  if (!signaturesMatch(hmac, expected)) throw new HttpError(403, 'GATEWAY_SIGNATURE_INVALID', 'Invalid gateway signature');
  return { userId, email, role, requestId };
}

let lastPrune = 0;

/** One-time request ids, stored in the catalog DB (shared by all API replicas). */
async function claimRequestId(requestId: string): Promise<boolean> {
  const r = await catalog().query(
    `INSERT INTO gateway_nonces (request_id, expires_at)
     VALUES ($1, now() + make_interval(secs => $2)) ON CONFLICT DO NOTHING`,
    [requestId.slice(0, 100), config.GATEWAY_TOLERANCE_S * 2]);
  if (Date.now() - lastPrune > 60_000) {
    lastPrune = Date.now();
    catalog().query('DELETE FROM gateway_nonces WHERE expires_at < now()').catch(() => undefined);
  }
  return r.rowCount === 1;
}

/**
 * Express middleware. Signed requests (from the backend's /scale route) are
 * verified and get `res.locals.identity`. Unsigned requests are rejected when
 * REQUIRE_GATEWAY=true; in dev they're allowed (drills, k6 on 127.0.0.1) and
 * act as an anonymous operator.
 */
export function gatewayAuth() {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!config.GATEWAY_HMAC_SECRET) {
        if (config.REQUIRE_GATEWAY) throw unavailable('GATEWAY_HMAC_SECRET is not configured');
        return next();
      }
      const id = verifyGatewayHeaders(req.headers, req.method, req.originalUrl, config.GATEWAY_HMAC_SECRET, config.GATEWAY_TOLERANCE_S);
      if (!id) {
        if (config.REQUIRE_GATEWAY) throw new HttpError(403, 'GATEWAY_REQUIRED', 'Requests must come through the API gateway');
        return next();
      }
      let fresh: boolean;
      try {
        fresh = await claimRequestId(id.requestId);
      } catch (err) {
        logger.error('Nonce store unavailable', { error: (err as Error).message });
        throw unavailable('Replay check unavailable'); // fail closed
      }
      if (!fresh) throw new HttpError(403, 'GATEWAY_REPLAY', 'Request id already used');
      res.locals['identity'] = { userId: id.userId, email: id.email, role: id.role } satisfies Identity;
      next();
    } catch (err) {
      next(err);
    }
  };
}

export function identityOf(res: Response): Identity | null {
  return (res.locals['identity'] as Identity | undefined) ?? null;
}
