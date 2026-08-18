import { Router, Request, Response } from 'express';
import { getRedisClient } from '../lib/redis';

export const concurrencyRouter = Router();

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const RACE_DELAY = 80; // ms — wide enough to guarantee concurrent overlap

// ── POST /reset ────────────────────────────────────────────────
/** Reset the shared balance, version, and any leftover lock to a clean baseline. */
concurrencyRouter.post('/reset', async (_req: Request, res: Response) => {
  const redis = getRedisClient();
  await redis.set('conc:balance', '1000');
  await redis.set('conc:version', '1');
  await redis.del('conc:lock');
  res.json({ balance: 1000, version: 1 });
});

// ── GET /state ─────────────────────────────────────────────────
concurrencyRouter.get('/state', async (_req: Request, res: Response) => {
  const redis = getRedisClient();
  const [balance, version] = await Promise.all([
    redis.get('conc:balance'),
    redis.get('conc:version'),
  ]);
  res.json({ balance: Number(balance ?? 1000), version: Number(version ?? 1) });
});

// ── POST /race — transfer WITHOUT lock (demonstrates race condition) ──
/**
 * Read-modify-write the balance with an artificial delay between READ and
 * WRITE. Fire several of these in parallel from the UI and you'll see lost
 * updates: two callers both read 1000, both write 990, and 10 silently vanishes.
 */
concurrencyRouter.post('/race', async (req: Request, res: Response) => {
  const { amount } = req.body as { amount: number };
  const redis = getRedisClient();
  const opId = Math.random().toString(36).slice(2, 6);
  const t0 = Date.now();

  // READ
  const raw = await redis.get('conc:balance');
  const balanceBefore = Number(raw ?? 0);

  // Artificial delay — makes the race window wide enough to guarantee overlap
  await sleep(RACE_DELAY);

  // WRITE — by now, another request may have already written a different value
  const balanceAfter = balanceBefore - amount;
  await redis.set('conc:balance', String(balanceAfter));

  const finalRaw = await redis.get('conc:balance');
  res.json({
    opId,
    mode: 'race',
    balanceBefore,
    balanceAfter,
    amount,
    durationMs: Date.now() - t0,
    finalBalance: Number(finalRaw),
    note: 'No lock — concurrent requests may have overwritten each other',
  });
});

// ── POST /locked — transfer WITH Redis distributed lock ────────
/**
 * Same transfer, but serialized through a Redis distributed lock
 * (a.k.a. the SETNX-with-TTL pattern). Spin-waits up to LOCK_TIMEOUT_MS
 * trying to grab the lock, runs the critical section, then releases via
 * a Lua script so only the holder can delete its own lock.
 */
concurrencyRouter.post('/locked', async (req: Request, res: Response) => {
  const { amount } = req.body as { amount: number };
  const redis = getRedisClient();
  const opId = Math.random().toString(36).slice(2, 6);
  const lockKey = 'conc:lock';
  const lockValue = opId; // unique value so only the holder can release it
  const LOCK_TTL_MS = 5000; // auto-expire if holder crashes
  const LOCK_RETRY_MS = 20;
  const LOCK_TIMEOUT_MS = 4000;
  const t0 = Date.now();

  // ── Acquire lock (spin-wait with timeout) ──
  // Poll every LOCK_RETRY_MS until either we win the lock or the overall
  // LOCK_TIMEOUT_MS elapses (in which case we bail out with 503 below).
  let acquired = false;
  let waitMs = 0;
  while (Date.now() - t0 < LOCK_TIMEOUT_MS) {
    // SET key value NX PX ttl — single atomic op:
    //   NX → only set if the key doesn't already exist (so we never steal an active lock)
    //   PX → auto-expire after LOCK_TTL_MS so a crashed holder can't deadlock everyone
    const result = await redis.set(lockKey, lockValue, 'PX', LOCK_TTL_MS, 'NX');
    if (result === 'OK') { acquired = true; break; }
    await sleep(LOCK_RETRY_MS);
    waitMs += LOCK_RETRY_MS;
  }

  if (!acquired) {
    res.status(503).json({ error: 'Could not acquire lock — timeout', opId });
    return;
  }

  const lockAcquiredAt = Date.now() - t0;

  try {
    // ── Critical section ──
    const balanceBefore = Number(await redis.get('conc:balance') ?? 0);
    await sleep(RACE_DELAY); // same delay — shows lock prevents race even with delay
    const balanceAfter = balanceBefore - amount;
    await redis.set('conc:balance', String(balanceAfter));

    res.json({
      opId, mode: 'locked', balanceBefore, balanceAfter, amount,
      lockWaitMs: waitMs, lockAcquiredAfterMs: lockAcquiredAt,
      durationMs: Date.now() - t0,
      note: 'Lock serialized this request — no other request could read/write during critical section',
    });
  } finally {
    // ── Release lock — only if we still own it (Lua script for atomicity) ──
    // Without the GET-then-DEL check, a slow holder whose lock had already
    // expired (and been reacquired by someone else) would delete the new
    // owner's lock. Lua keeps GET+DEL inside one Redis command tick.
    const releaseLua = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        return redis.call("del", KEYS[1])
      else
        return 0
      end
    `;
    await redis.eval(releaseLua, 1, lockKey, lockValue);
  }
});

// ── POST /optimistic — transfer with optimistic locking (no Redis lock) ──
/**
 * No lock — instead, every write also bumps a version counter, and the write
 * only commits if the version matches what we read (compare-and-swap). On
 * conflict we retry up to MAX_RETRIES with a short backoff. Cheaper than
 * locking under low contention; degrades under heavy contention.
 */
concurrencyRouter.post('/optimistic', async (req: Request, res: Response) => {
  const { amount } = req.body as { amount: number };
  const redis = getRedisClient();
  const opId = Math.random().toString(36).slice(2, 6);
  const t0 = Date.now();
  const MAX_RETRIES = 5;
  let retries = 0;

  while (retries < MAX_RETRIES) {
    // READ current state + version
    const [rawBal, rawVer] = await Promise.all([
      redis.get('conc:balance'),
      redis.get('conc:version'),
    ]);
    const balanceBefore = Number(rawBal ?? 0);
    const version = Number(rawVer ?? 1);

    await sleep(RACE_DELAY);

    const balanceAfter = balanceBefore - amount;
    const newVersion = version + 1;

    // Compare-and-swap: only write IF version hasn't changed (Lua for atomicity).
    // The version GET + balance SET + version SET must all happen as one
    // indivisible step; Lua runs server-side under the Redis single-thread.
    const casLua = `
      if redis.call("get", KEYS[1]) == ARGV[1] then
        redis.call("set", KEYS[1], ARGV[2])
        redis.call("set", KEYS[2], ARGV[3])
        return 1
      else
        return 0
      end
    `;
    const ok = await redis.eval(
      casLua, 2,
      'conc:version', 'conc:balance',
      String(version), String(balanceAfter), String(newVersion),
    );

    if (ok === 1) {
      return res.json({
        opId, mode: 'optimistic', balanceBefore, balanceAfter, amount,
        version, newVersion, retries, durationMs: Date.now() - t0,
        note: retries > 0 ? `Retried ${retries} time(s) due to version conflict` : 'Succeeded on first attempt',
      });
    }

    retries++;
    await sleep(10); // brief backoff before retry
  }

  res.status(409).json({ error: 'Max retries exceeded — too much contention', opId, retries });
});
