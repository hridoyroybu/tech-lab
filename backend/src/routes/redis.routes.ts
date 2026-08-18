import { Router, Request, Response } from 'express';
import { getRedisClient } from '../lib/redis';

export const redisRouter = Router();

/** Wrap a Redis call with a 3-second timeout; returns 503 if Redis is offline. */
async function withRedis<T>(res: Response, fn: () => Promise<T>): Promise<void> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Redis timeout')), 3000),
  );
  try {
    const result = await Promise.race([fn(), timeout]);
    res.json(result);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('timeout') || msg.includes('ECONNREFUSED')) {
      res.status(503).json({ error: 'Redis is not available. Start Redis to use this feature.' });
    } else {
      throw err; // let express-async-errors handle it
    }
  }
}

const CACHE_KEY = 'tech-lab:slow-data';
const PUBSUB_CHANNEL = 'tech-lab:events';

// ── KV: list all keys ──────────────────────────────────────────
redisRouter.get('/keys', async (_req: Request, res: Response) => {
  await withRedis(res, async () => {
    const client = getRedisClient();
    const keys = await client.keys('*');

    const entries: Array<{ key: string; value: string; ttl: number }> = [];
    for (const key of keys) {
      const type = await client.type(key);
      if (type !== 'string') {
        continue;
      }
      const value = await client.get(key);
      const ttl = await client.ttl(key);
      entries.push({ key, value: value ?? '', ttl });
    }
    return { entries };
  });
});

// ── KV: set key ────────────────────────────────────────────────
redisRouter.post('/set', async (req: Request, res: Response) => {
  const { key, value, ttl } = req.body as { key: string; value: string; ttl?: number };
  if (!key || value === undefined) { res.status(400).json({ error: 'key and value required' }); return; }
  await withRedis(res, async () => {
    const client = getRedisClient();
    if (ttl && ttl > 0) await client.set(key, value, 'EX', ttl);
    else await client.set(key, value);
    return { ok: true };
  });
});

// ── KV: get key ────────────────────────────────────────────────
redisRouter.get('/get/:key', async (req: Request, res: Response) => {
  await withRedis(res, async () => {
    const client = getRedisClient();
    const value = await client.get(req.params['key']);
    const ttl = await client.ttl(req.params['key']);
    return { value, ttl };
  });
});

// ── KV: delete key ─────────────────────────────────────────────
redisRouter.delete('/del/:key', async (req: Request, res: Response) => {
  await withRedis(res, async () => {
    const deleted = await getRedisClient().del(req.params['key']);
    return { deleted };
  });
});

// ── Cache: slow endpoint with Redis cache ──────────────────────
redisRouter.get('/cache/slow-data', async (_req: Request, res: Response) => {
  await withRedis(res, async () => {
    const client = getRedisClient();
    const cached = await client.get(CACHE_KEY);
    if (cached) {
      const ttl = await client.ttl(CACHE_KEY);
      return { data: JSON.parse(cached), cacheHit: true, ttl };
    }
    await new Promise(r => setTimeout(r, 800));
    const data = {
      generatedAt: new Date().toISOString(),
      primes: sieve(500),
      message: 'This expensive result is now cached for 30 seconds.',
    };
    await client.set(CACHE_KEY, JSON.stringify(data), 'EX', 30);
    return { data, cacheHit: false, ttl: 30 };
  });
});

// ── Cache: invalidate ─────────────────────────────────────────
redisRouter.delete('/cache/slow-data', async (_req: Request, res: Response) => {
  await withRedis(res, async () => {
    await getRedisClient().del(CACHE_KEY);
    return { ok: true };
  });
});

// ── JSON: set structured object ────────────────────────────────
redisRouter.post('/json/set', async (req: Request, res: Response) => {
  const { key, value } = req.body as { key: string; value: unknown };
  if (!key || value === undefined) { res.status(400).json({ error: 'key and value required' }); return; }
  await withRedis(res, async () => {
    await getRedisClient().set(key, JSON.stringify(value), 'EX', 300);
    return { ok: true };
  });
});

// ── JSON: get structured object ────────────────────────────────
redisRouter.get('/json/get/:key', async (req: Request, res: Response) => {
  await withRedis(res, async () => {
    const raw = await getRedisClient().get(req.params['key']);
    if (!raw) return { value: null };
    try { return { value: JSON.parse(raw) }; } catch { return { value: raw }; }
  });
});

// ── Pub/Sub: publish ───────────────────────────────────────────
redisRouter.post('/publish', async (req: Request, res: Response) => {
  const { message } = req.body as { message: string };
  if (!message) { res.status(400).json({ error: 'message required' }); return; }
  await withRedis(res, async () => {
    const receivers = await getRedisClient().publish(PUBSUB_CHANNEL, JSON.stringify({
      message,
      sentAt: new Date().toISOString(),
    }));
    return { ok: true, receivers };
  });
});

// ── helpers ────────────────────────────────────────────────────
/** Sieve of Eratosthenes — generates primes up to `limit`. Used as a cheap CPU-bound payload for the cache demo. */
function sieve(limit: number): number[] {
  const composite = new Uint8Array(limit + 1);
  for (let i = 2; i * i <= limit; i++) {
    if (!composite[i]) for (let j = i * i; j <= limit; j += i) composite[j] = 1;
  }
  return Array.from({ length: limit - 1 }, (_, i) => i + 2).filter(n => !composite[n]);
}

export { PUBSUB_CHANNEL };
