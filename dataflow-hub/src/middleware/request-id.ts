import { Request, Response, NextFunction } from 'express';
import crypto from 'crypto';

/**
 * Generates or propagates a unique request/correlation ID for every incoming
 * request. If Server 1 already set `x-request-id`, we reuse it so logs can be
 * correlated across both servers. Otherwise we generate a fresh UUID.
 *
 * The ID is attached to `res.locals.requestId` for downstream middleware and
 * added to the response headers so the frontend can include it in error reports.
 */
export function requestIdMiddleware(req: Request, res: Response, next: NextFunction): void {
  const requestId = (req.headers['x-request-id'] as string) || crypto.randomUUID();
  res.locals.requestId = requestId;
  res.setHeader('x-request-id', requestId);
  next();
}
