import { Router, Request, Response } from 'express';
import { getMetrics } from '../lib/metrics';

export const metricsRouter = Router();

// ── GET /metrics/snapshot — one-shot JSON snapshot ───────────────
/** One-shot pull of current metrics. Cheaper than /stream when the caller only needs a single sample. */
metricsRouter.get('/snapshot', (_req: Request, res: Response) => {
  res.json(getMetrics());
});

// ── GET /metrics/stream — SSE stream, pushes every 2 seconds ─────
/**
 * SSE push of the same payload every 2s. Sends an immediate first frame so
 * the dashboard renders without waiting for the first interval to fire.
 * Mounted before verifyToken in index.ts (EventSource can't send Authorization).
 */
metricsRouter.get('/stream', (req: Request, res: Response) => {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 3000\n\n');

  const push = (): void => {
    const data = getMetrics();
    res.write(`data: ${JSON.stringify(data)}\n\n`);
  };

  push(); // immediate first push
  const interval = setInterval(push, 2000);
  req.on('close', () => clearInterval(interval));
});
