import Redis from 'ioredis';
import { config } from '../../config';
import { logger } from '../../lib/logger';
import { notFound } from '../../lib/errors';
import { shardRouter } from '../../platform/shard-router';

/**
 * Cache lab: cache-aside for an "expensive" account summary.
 *
 *   read:  GET key → HIT: return it
 *                  → MISS: load from Postgres, SET key with TTL (+ jitter)
 *   write: commit in Postgres first, THEN delete the key (never update it:
 *          two racing writers could leave the older value cached)
 *
 * Stampede (thundering herd): a hot key expires and 100 requests all miss at
 * once → 100 identical expensive queries. Protection modes:
 *   none         every miss queries the database
 *   singleflight one query per process; concurrent misses await the same promise
 *   lock         singleflight + a short Redis lock (SET NX PX) so only one
 *                process in the whole cluster loads; the others poll the cache
 *
 * The cache is optional: if Redis is down, reads go straight to Postgres.
 */

export type ProtectMode = 'none' | 'singleflight' | 'lock';
export const PROTECT_MODES: ProtectMode[] = ['none', 'singleflight', 'lock'];
export interface CacheSettings { enabled: boolean; ttlS: number; protect: ProtectMode; loadCostMs: number }

const DEFAULTS: CacheSettings = { enabled: true, ttlS: 30, protect: 'lock', loadCostMs: 150 };
const SETTINGS_KEY = 'cache:settings';
const STATS_KEY = 'cache:stats';
const keyOf = (accountId: string) => `acct-summary:${accountId}`;

let client: Redis | null = null;
function redis(): Redis | null {
  if (!config.CACHE_REDIS_URL) return null;
  if (!client) {
    client = new Redis(config.CACHE_REDIS_URL, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,      // fail fast instead of queueing while Redis is down
      connectTimeout: 1000,
      lazyConnect: false,
    });
    client.on('error', err => logger.debug('Cache Redis error', { error: err.message }));
  }
  return client;
}

export async function closeCache(): Promise<void> {
  await client?.quit().catch(() => undefined);
  client = null;
}

// Settings live in Redis so every replica uses the same ones; cached here for 1 s.
let settingsCache: { at: number; value: CacheSettings } | null = null;
export async function getSettings(): Promise<CacheSettings> {
  if (settingsCache && Date.now() - settingsCache.at < 1000) return settingsCache.value;
  let value = DEFAULTS;
  try {
    const raw = await redis()?.get(SETTINGS_KEY);
    if (raw) value = { ...DEFAULTS, ...JSON.parse(raw) as Partial<CacheSettings> };
  } catch { /* Redis down → defaults */ }
  settingsCache = { at: Date.now(), value };
  return value;
}

export async function updateSettings(patch: Partial<CacheSettings>): Promise<CacheSettings> {
  const next = { ...(await getSettings()), ...patch };
  await redis()?.set(SETTINGS_KEY, JSON.stringify(next));
  settingsCache = { at: Date.now(), value: next };
  return next;
}

function count(field: 'hits' | 'misses' | 'db_loads' | 'lock_waits' | 'invalidations' | 'errors') {
  redis()?.hincrby(STATS_KEY, field, 1).catch(() => undefined);
}

/** The deliberately "expensive" read: account + payment aggregates (+ simulated cost). */
async function loadSummary(accountId: string, costMs: number) {
  count('db_loads');
  const rows = await shardRouter.query<Record<string, unknown>>(accountId,
    `SELECT a.account_id, a.owner, a.currency, a.balance_minor,
            (SELECT count(*) FROM payments p WHERE p.account_id = a.account_id)                          AS payments,
            (SELECT count(*) FROM payments p WHERE p.account_id = a.account_id AND p.status = 'SUCCEEDED') AS succeeded,
            (SELECT max(updated_at) FROM payments p WHERE p.account_id = a.account_id)                    AS last_payment_at,
            now() AS loaded_at, pg_sleep($2::float / 1000) IS NULL AS _
       FROM accounts a WHERE a.account_id = $1`, [accountId, costMs]);
  if (!rows[0]) throw notFound('Account');
  const { _: _ignored, ...summary } = rows[0];
  return summary;
}

const inFlight = new Map<string, Promise<Record<string, unknown>>>();
function singleFlight(key: string, fn: () => Promise<Record<string, unknown>>) {
  let p = inFlight.get(key);
  if (!p) {
    p = fn().finally(() => inFlight.delete(key));
    inFlight.set(key, p);
  }
  return p;
}

export type CacheOutcome = 'HIT' | 'MISS' | 'WAITED' | 'BYPASS';

export async function getAccountSummary(accountId: string): Promise<{ summary: Record<string, unknown>; cache: CacheOutcome }> {
  const s = await getSettings();
  const r = redis();
  if (!s.enabled || !r) return { summary: await loadSummary(accountId, s.loadCostMs), cache: 'BYPASS' };
  const key = keyOf(accountId);

  try {
    const hit = await r.get(key);
    if (hit) { count('hits'); return { summary: JSON.parse(hit), cache: 'HIT' }; }
  } catch {
    count('errors');
    return { summary: await loadSummary(accountId, s.loadCostMs), cache: 'BYPASS' };
  }
  count('misses');

  const loadAndStore = async () => {
    const summary = await loadSummary(accountId, s.loadCostMs);
    // Jitter (±10%) so keys written together don't all expire together.
    const ttl = Math.max(1, Math.round(s.ttlS * (0.9 + Math.random() * 0.2)));
    await r.set(key, JSON.stringify(summary), 'EX', ttl).catch(() => count('errors'));
    return summary;
  };

  if (s.protect === 'none') return { summary: await loadAndStore(), cache: 'MISS' };
  if (s.protect === 'singleflight') return { summary: await singleFlight(key, loadAndStore), cache: 'MISS' };

  // lock: one loader per cluster; the rest wait briefly for the cache to fill.
  return singleFlight(key, async () => {
    const lockKey = `lock:${key}`;
    const got = await r.set(lockKey, '1', 'PX', Math.max(2000, s.loadCostMs * 4), 'NX').catch(() => 'OK');
    if (got === 'OK') {
      try { return await loadAndStore(); } finally { await r.del(lockKey).catch(() => undefined); }
    }
    count('lock_waits');
    const deadline = Date.now() + Math.max(2000, s.loadCostMs * 4);
    while (Date.now() < deadline) {
      await new Promise(res => setTimeout(res, 20));
      const v = await r.get(key).catch(() => null);
      if (v) return JSON.parse(v) as Record<string, unknown>;
    }
    return loadAndStore();             // lock holder died or is very slow: load ourselves
  }).then(summary => ({ summary, cache: 'WAITED' as CacheOutcome }));
}

/** Call AFTER the database commit. */
export async function invalidateAccount(accountId: string): Promise<void> {
  const r = redis();
  if (!r) return;
  try {
    const n = await r.del(keyOf(accountId));
    if (n) count('invalidations');
  } catch { count('errors'); }
}

export async function cacheStatus() {
  const r = redis();
  const settings = await getSettings();
  if (!r) return { configured: false, settings };
  try {
    const [stats, info, keys] = await Promise.all([
      r.hgetall(STATS_KEY),
      r.info('memory'),
      r.dbsize(),
    ]);
    const mem = /used_memory_human:(\S+)/.exec(info)?.[1];
    const max = /maxmemory_human:(\S+)/.exec(info)?.[1];
    const policy = /maxmemory_policy:(\S+)/.exec(info)?.[1];
    const n = (k: string) => Number(stats[k] ?? 0);
    const lookups = n('hits') + n('misses');
    return {
      configured: true, up: true, settings, keys,
      memory: { used: mem, max, policy },
      stats: {
        hits: n('hits'), misses: n('misses'), db_loads: n('db_loads'), lock_waits: n('lock_waits'),
        invalidations: n('invalidations'), errors: n('errors'),
        hit_ratio: lookups ? Math.round((n('hits') / lookups) * 1000) / 10 : null,
      },
    };
  } catch (err) {
    return { configured: true, up: false, settings, error: (err as Error).message };
  }
}

export async function resetCacheStats(): Promise<void> {
  await redis()?.del(STATS_KEY);
}

export async function dropCachedSummary(accountId: string): Promise<void> {
  await redis()?.del(keyOf(accountId));
}
