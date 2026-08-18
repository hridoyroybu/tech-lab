import { Router, Request, Response } from 'express';

export const sseRouter = Router();

// ── Shared SSE header helper ───────────────────────────────────
// Sets the four mandatory SSE headers, flushes them so the browser starts
// receiving immediately, and writes a `retry: 3000` hint telling
// EventSource to wait 3s before auto-reconnecting on disconnect.
// X-Accel-Buffering:no disables nginx response buffering in production.
// Note: SSE routes are mounted before verifyToken in index.ts because
// the EventSource API can't send custom Authorization headers.
function initSse(res: Response): void {
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.setHeader('X-Accel-Buffering', 'no');
  res.flushHeaders();
  res.write('retry: 3000\n\n');
}

/** Write one SSE frame. Pass `event` to give it a name (for addEventListener), or null for the default 'message' channel. */
function send(res: Response, event: string | null, data: unknown): void {
  if (event) res.write(`event: ${event}\n`);
  res.write(`data: ${JSON.stringify(data)}\n\n`);
}

// ── Clamp a value within [min, max] ───────────────────────────
function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

// ── 1. Live server metrics — streams every second ──────────────
/** Emits simulated CPU/memory/request counters once per second until the client disconnects. */
sseRouter.get('/live-stats', (_req: Request, res: Response) => {
  initSse(res);

  let cpu      = 45;
  let memory   = 60;
  let requests = 1024;

  const interval = setInterval(() => {
    cpu      = clamp(cpu      + (Math.random() * 10 - 5), 10, 90);
    memory   = clamp(memory   + (Math.random() * 10 - 5), 10, 90);
    requests = requests + Math.floor(Math.random() * 20) + 1;

    send(res, null, {
      cpu:       Math.round(cpu),
      memory:    Math.round(memory),
      requests,
      timestamp: new Date().toISOString(),
    });
  }, 1000);

  _req.on('close', () => clearInterval(interval));
});

// ── 2. Log stream — streams every 800 ms ──────────────────────
const LOG_MESSAGES = [
  'GET /api/health 200 8ms',
  'GET /api/me 200 15ms',
  'POST /api/redis/set 201 22ms',
  'GET /api/redis/keys 200 11ms',
  'JWT verification succeeded — sub: user-7f3a',
  'Cache HIT tech-lab:slow-data (TTL 27s)',
  'Cache MISS tech-lab:slow-data — computing',
  'Redis PING OK (1ms)',
  'GET /api/dynamodb/notes 200 45ms',
  'Slow query detected: SELECT * FROM users took 312ms',
  'WebSocket client connected — id: ws-9d2b',
  'WebSocket client disconnected — id: ws-9d2b',
  'POST /auth/token 200 38ms',
  'Rate-limit bucket refilled: 9/10 tokens',
  'GET /api/s3/list 200 67ms',
  'GraphQL query resolved in 19ms',
  'GET /api/n-plus-one/posts 200 203ms',
  'Cache MISS — falling back to DB',
  'Redis pub/sub message received on tech-lab:events',
  'OPTIONS /api/me 204 2ms (CORS preflight)',
];

type LogLevel = 'INFO' | 'WARN' | 'ERROR';

function pickLevel(): LogLevel {
  const r = Math.random();
  if (r < 0.75) return 'INFO';
  if (r < 0.92) return 'WARN';
  return 'ERROR';
}

/** Pushes a fake log line (INFO/WARN/ERROR weighted 75/17/8) every 800 ms. */
sseRouter.get('/log-stream', (_req: Request, res: Response) => {
  initSse(res);

  const interval = setInterval(() => {
    const level   = pickLevel();
    const message = LOG_MESSAGES[Math.floor(Math.random() * LOG_MESSAGES.length)];

    send(res, 'log', {
      level,
      message,
      ts: new Date().toISOString(),
    });
  }, 800);

  _req.on('close', () => clearInterval(interval));
});

// ── 3. Countdown — one-shot, 10 → 0, then closes ─────────────
/**
 * Counts 10 → 0 with one tick per second, then sends a 'done' event and closes
 * the response. Uses a single mutable timeout ref (not setInterval) so the
 * 'close' listener only needs to be registered once instead of per tick.
 */
sseRouter.get('/countdown', (_req: Request, res: Response) => {
  initSse(res);

  let count = 10;
  let closed = false;
  // Single mutable ref — avoids accumulating one listener per tick
  let currentTimeout: ReturnType<typeof setTimeout> | undefined;

  // Register the close listener exactly once
  _req.on('close', () => {
    closed = true;
    clearTimeout(currentTimeout);
  });

  const tick = (): void => {
    if (closed) return;

    send(res, 'tick', { count });

    if (count === 0) {
      send(res, 'done', { message: 'Countdown complete' });
      res.end();
      return;
    }

    count--;
    currentTimeout = setTimeout(tick, 1000);
  };

  currentTimeout = setTimeout(tick, 1000);
});
