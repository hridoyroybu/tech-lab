import { Request, Response, NextFunction } from 'express';
import { recordRequest } from '../lib/metrics';

/**
 * Records each request's method, path, status, and duration. Uses the
 * `finish` event (fired after headers + body are flushed) so we capture the
 * *real* status code and total handler time, not the value at middleware entry.
 */
export function metricsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const start = Date.now();
  // Not req.path: inside a mounted router Express removes the prefix ("/metrics", "/api/redis") from it.
  const path = req.originalUrl.split('?')[0]!;

  res.on('finish', () => {
    // Skipped to avoid a feedback loop where polling /metrics inflates its own numbers.
    if (path.startsWith('/metrics')) return;
    recordRequest(req.method, path, res.statusCode, Date.now() - start);
  });

  next();
}
