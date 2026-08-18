import { Request, Response, NextFunction } from 'express';
import { recordRequest } from '../lib/metrics';

/**
 * Records each request's method, path, status, and duration. Uses the
 * `finish` event (fired after headers + body are flushed) so we capture the
 * *real* status code and total handler time, not the value at middleware entry.
 * The /metrics endpoints (especially the SSE stream) are skipped to avoid a
 * feedback loop where polling /metrics inflates its own numbers.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  res.on('finish', () => {
    if (req.path.startsWith('/metrics')) return;
    recordRequest(req.method, req.path, res.statusCode, Date.now() - start);
  });
  next();
}
