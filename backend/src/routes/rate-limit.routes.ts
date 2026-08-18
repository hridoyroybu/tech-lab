import { Router, Request, Response } from 'express';

export const rateLimitRouter = Router();

// ── In-memory state per algorithm ──────────────────────────────
interface BucketState {
  tokens: number;
  lastRefill: number;    // ms timestamp
}

interface WindowState {
  hits: number[];        // timestamps of requests in the window
}

interface SlidingState {
  hits: number[];
}

const buckets  = new Map<string, BucketState>();
const fixed    = new Map<string, WindowState>();
const sliding  = new Map<string, SlidingState>();

// ── Helpers ────────────────────────────────────────────────────
const BUCKET_CAPACITY  = 8;
const BUCKET_REFILL_PS = 2;       // tokens per second
const FIXED_WINDOW_MS  = 10_000;  // 10 s window
const FIXED_LIMIT      = 6;
const SLIDING_WINDOW_MS = 10_000;
const SLIDING_LIMIT    = 6;

function clientKey(req: Request): string {
  // Use a demo-specific header so each browser tab can have its own state
  return req.headers['x-demo-client'] as string || 'default';
}

// ── Token Bucket ───────────────────────────────────────────────
/**
 * Token bucket: bucket holds up to BUCKET_CAPACITY tokens and refills at
 * BUCKET_REFILL_PS tokens/sec. Each request costs 1 token. Allows short
 * bursts (drain the whole bucket) but a sustained rate at refill speed.
 */
rateLimitRouter.post('/token-bucket/request', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now = Date.now();
  let state = buckets.get(key);

  if (!state) {
    state = { tokens: BUCKET_CAPACITY, lastRefill: now };
  }

  // Refill tokens based on elapsed time
  const elapsed = (now - state.lastRefill) / 1000;
  const refill  = Math.floor(elapsed * BUCKET_REFILL_PS);
  if (refill > 0) {
    state.tokens     = Math.min(BUCKET_CAPACITY, state.tokens + refill);
    state.lastRefill = now;
  }

  if (state.tokens >= 1) {
    state.tokens -= 1;
    buckets.set(key, state);
    res.json({
      allowed: true,
      tokens: state.tokens,
      capacity: BUCKET_CAPACITY,
      refillRate: BUCKET_REFILL_PS,
      message: `Request allowed. ${state.tokens} token(s) remaining.`,
    });
  } else {
    buckets.set(key, state);
    const nextRefillMs = Math.ceil((1 / BUCKET_REFILL_PS) * 1000);
    res.status(429).json({
      allowed: false,
      tokens: 0,
      capacity: BUCKET_CAPACITY,
      refillRate: BUCKET_REFILL_PS,
      retryAfterMs: nextRefillMs,
      message: `429 Too Many Requests — bucket empty. Retry in ~${Math.ceil(nextRefillMs / 1000)}s.`,
    });
  }
});

rateLimitRouter.post('/token-bucket/reset', (req: Request, res: Response) => {
  buckets.delete(clientKey(req));
  res.json({ ok: true, tokens: BUCKET_CAPACITY, capacity: BUCKET_CAPACITY });
});

rateLimitRouter.get('/token-bucket/status', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now  = Date.now();
  const state = buckets.get(key) ?? { tokens: BUCKET_CAPACITY, lastRefill: now };
  const elapsed = (now - state.lastRefill) / 1000;
  const refill  = Math.floor(elapsed * BUCKET_REFILL_PS);
  const current = Math.min(BUCKET_CAPACITY, state.tokens + refill);
  res.json({ tokens: current, capacity: BUCKET_CAPACITY, refillRate: BUCKET_REFILL_PS });
});

// ── Fixed Window ───────────────────────────────────────────────
/**
 * Fixed window: aligns to wall-clock windows of FIXED_WINDOW_MS. Cheap and
 * simple, but suffers from the classic edge-burst problem — a client can
 * fire 2×limit requests by stacking them around the window boundary.
 */
rateLimitRouter.post('/fixed-window/request', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now = Date.now();
  let state = fixed.get(key) ?? { hits: [] };

  // Drop hits outside the current window
  const windowStart = Math.floor(now / FIXED_WINDOW_MS) * FIXED_WINDOW_MS;
  state.hits = state.hits.filter(t => t >= windowStart);

  const windowEndsIn = FIXED_WINDOW_MS - (now % FIXED_WINDOW_MS);

  if (state.hits.length < FIXED_LIMIT) {
    state.hits.push(now);
    fixed.set(key, state);
    res.json({
      allowed: true,
      count: state.hits.length,
      limit: FIXED_LIMIT,
      windowMs: FIXED_WINDOW_MS,
      windowResetsIn: windowEndsIn,
      message: `Request allowed. ${state.hits.length}/${FIXED_LIMIT} in this window.`,
    });
  } else {
    fixed.set(key, state);
    res.status(429).json({
      allowed: false,
      count: state.hits.length,
      limit: FIXED_LIMIT,
      windowMs: FIXED_WINDOW_MS,
      windowResetsIn: windowEndsIn,
      retryAfterMs: windowEndsIn,
      message: `429 Too Many Requests — ${FIXED_LIMIT}/${FIXED_LIMIT} hit. Window resets in ${Math.ceil(windowEndsIn / 1000)}s.`,
    });
  }
});

rateLimitRouter.post('/fixed-window/reset', (req: Request, res: Response) => {
  fixed.delete(clientKey(req));
  res.json({ ok: true });
});

rateLimitRouter.get('/fixed-window/status', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now = Date.now();
  const state = fixed.get(key) ?? { hits: [] };
  const windowStart = Math.floor(now / FIXED_WINDOW_MS) * FIXED_WINDOW_MS;
  const validHits = state.hits.filter(t => t >= windowStart);
  const windowEndsIn = FIXED_WINDOW_MS - (now % FIXED_WINDOW_MS);
  res.json({ count: validHits.length, limit: FIXED_LIMIT, windowMs: FIXED_WINDOW_MS, windowResetsIn: windowEndsIn });
});

// ── Sliding Window ─────────────────────────────────────────────
/**
 * Sliding window: rolling SLIDING_WINDOW_MS interval — always counts the
 * last N milliseconds. Eliminates the fixed-window edge-burst at the cost
 * of storing one timestamp per recent hit.
 */
rateLimitRouter.post('/sliding-window/request', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now = Date.now();
  let state = sliding.get(key) ?? { hits: [] };

  // Keep only hits within the rolling window
  state.hits = state.hits.filter(t => now - t < SLIDING_WINDOW_MS);

  if (state.hits.length < SLIDING_LIMIT) {
    state.hits.push(now);
    sliding.set(key, state);
    res.json({
      allowed: true,
      count: state.hits.length,
      limit: SLIDING_LIMIT,
      windowMs: SLIDING_WINDOW_MS,
      oldestHitAge: state.hits.length > 0 ? now - state.hits[0] : 0,
      message: `Request allowed. ${state.hits.length}/${SLIDING_LIMIT} in the last 10s.`,
    });
  } else {
    sliding.set(key, state);
    const retryAfterMs = SLIDING_WINDOW_MS - (now - state.hits[0]);
    res.status(429).json({
      allowed: false,
      count: state.hits.length,
      limit: SLIDING_LIMIT,
      windowMs: SLIDING_WINDOW_MS,
      retryAfterMs,
      message: `429 Too Many Requests — ${SLIDING_LIMIT}/${SLIDING_LIMIT} in window. Oldest hit expires in ${Math.ceil(retryAfterMs / 1000)}s.`,
    });
  }
});

rateLimitRouter.post('/sliding-window/reset', (req: Request, res: Response) => {
  sliding.delete(clientKey(req));
  res.json({ ok: true });
});

rateLimitRouter.get('/sliding-window/status', (req: Request, res: Response) => {
  const key = clientKey(req);
  const now = Date.now();
  const state = sliding.get(key) ?? { hits: [] };
  const validHits = state.hits.filter(t => now - t < SLIDING_WINDOW_MS);
  res.json({ count: validHits.length, limit: SLIDING_LIMIT, windowMs: SLIDING_WINDOW_MS });
});
