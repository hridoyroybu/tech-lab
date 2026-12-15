import { Pool, PoolClient } from 'pg';
import { config } from '../config';
import { logger } from '../lib/logger';

/**
 * One small pool per physical shard node plus one for the catalog.
 * Pools are created lazily and closed on shutdown.
 */
const nodePools = new Map<number, Pool>();
let catalogPool: Pool | null = null;

function makePool(url: string, name: string): Pool {
  const pool = new Pool({
    connectionString: url,
    max: config.POOL_MAX,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 3_000,
    query_timeout: config.QUERY_TIMEOUT_MS,
    keepAlive: true,
    application_name: `scale-hub:${name}`,
  });
  pool.on('error', err => logger.warn('Idle Postgres client error', { pool: name, error: err.message }));
  return pool;
}

export function nodeCount(): number {
  return config.SHARD_NODE_URLS.length;
}

export function nodePool(nodeId: number): Pool {
  let pool = nodePools.get(nodeId);
  if (!pool) {
    const url = config.SHARD_NODE_URLS[nodeId];
    if (!url) throw new Error(`No URL configured for shard node ${nodeId}`);
    pool = makePool(url, `node${nodeId}`);
    nodePools.set(nodeId, pool);
  }
  return pool;
}

const replicaPools = new Map<number, Pool>();

/** Hot-standby replica of a shard node, or null when that node has none. */
export function replicaPool(nodeId: number): Pool | null {
  const url = config.REPLICA_URLS[nodeId];
  if (!url) return null;
  let pool = replicaPools.get(nodeId);
  if (!pool) {
    pool = makePool(url, `node${nodeId}-replica`);
    replicaPools.set(nodeId, pool);
  }
  return pool;
}

export function catalog(): Pool {
  if (!catalogPool) catalogPool = makePool(config.CATALOG_URL, 'catalog');
  return catalogPool;
}

/** Runs `fn` in a transaction on the given pool; rolls back on error. */
export async function withTx<T>(pool: Pool, fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  let result: T;
  try {
    await client.query('BEGIN');
    result = await fn(client);
    await client.query('COMMIT');
  } catch (err) {
    if (isConnectionError(err)) {
      // The connection is broken or stuck: don't reuse it (release(err) destroys it).
      client.release(err as Error);
    } else {
      await client.query('ROLLBACK').catch(() => undefined);
      client.release();
    }
    throw err;
  }
  client.release();
  return result;
}

/** Network-level failure talking to Postgres (as opposed to an SQL error). */
export function isConnectionError(err: unknown): boolean {
  const e = err as { code?: string; message?: string } | null;
  if (!e) return false;
  if (e.code && ['ECONNREFUSED', 'ECONNRESET', 'ETIMEDOUT', 'EHOSTUNREACH', 'ENOTFOUND', 'EPIPE', '57P01', '57P03'].includes(e.code)) return true;
  return /Query read timeout|Connection terminated|timeout exceeded when trying to connect|Client has encountered a connection error|Connection ended unexpectedly/i
    .test(e.message ?? '');
}

export async function closePools(): Promise<void> {
  const all = [...nodePools.values(), ...replicaPools.values(), ...(catalogPool ? [catalogPool] : [])];
  nodePools.clear();
  replicaPools.clear();
  catalogPool = null;
  await Promise.allSettled(all.map(p => p.end()));
}
