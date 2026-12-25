import crypto from 'crypto';
import { Client, Pool, PoolClient } from 'pg';
import { config, LOGICAL_SHARDS } from '../config';
import { catalog, nodePool, withTx } from './db';
import { isWrongShard, unavailable } from '../lib/errors';
import { logger } from '../lib/logger';

/**
 * Application-level sharding (ADR-003).
 *
 *   account_id ──hash──▶ logical shard (0..63) ──shard_map──▶ physical node
 *
 * 64 logical shards over a few nodes means moving data later is "move one
 * logical shard" (a bounded, filtered copy) instead of rehashing everything.
 *
 * The map is cached with its version. It is refreshed periodically and
 * immediately when a node rejects a write with WRONG_SHARD (its trigger
 * checks `owned_shards`), which is what happens right after a resharding move.
 */

/** Stable hash → logical shard. First 8 bytes of SHA-256, mod 64. */
export function logicalShardFor(key: string): number {
  const digest = crypto.createHash('sha256').update(key).digest();
  return Number(digest.readBigUInt64BE(0) % BigInt(LOGICAL_SHARDS));
}

export interface ShardMapEntry { logicalShard: number; nodeId: number; state: string }
export interface ShardTarget { logicalShard: number; nodeId: number; pool: Pool }

class ShardRouter {
  private map = new Map<number, ShardMapEntry>();
  private version = 0;
  private loadedAt = 0;
  private refreshing: Promise<void> | null = null;
  private timer: NodeJS.Timeout | null = null;
  private listener: Client | null = null;

  get mapVersion() { return this.version; }
  get isLoaded() { return this.map.size === LOGICAL_SHARDS; }

  entries(): ShardMapEntry[] {
    return [...this.map.values()].sort((a, b) => a.logicalShard - b.logicalShard);
  }

  async load(): Promise<void> {
    // Single-flight: concurrent WRONG_SHARD errors trigger one reload.
    if (!this.refreshing) {
      this.refreshing = (async () => {
        const { rows } = await catalog().query<{ logical_shard: number; node_id: number; state: string; version: string }>(
          'SELECT logical_shard, node_id, state, version FROM shard_map ORDER BY logical_shard',
        );
        if (rows.length !== LOGICAL_SHARDS) throw new Error(`shard_map has ${rows.length} rows, expected ${LOGICAL_SHARDS}`);
        const next = new Map<number, ShardMapEntry>();
        let version = 0;
        for (const r of rows) {
          next.set(r.logical_shard, { logicalShard: r.logical_shard, nodeId: r.node_id, state: r.state });
          version = Math.max(version, Number(r.version));
        }
        if (version !== this.version) logger.info('Shard map loaded', { version, nodes: new Set(rows.map(r => r.node_id)).size });
        this.map = next;
        this.version = version;
        this.loadedAt = Date.now();
      })().finally(() => { this.refreshing = null; });
    }
    return this.refreshing;
  }

  startAutoRefresh(): void {
    this.timer = setInterval(() => {
      this.load().catch(err => logger.warn('Shard map refresh failed', { error: (err as Error).message }));
    }, config.SHARD_MAP_REFRESH_MS);
    this.timer.unref();
    void this.listen();
  }

  /**
   * Push instead of poll: the shard mover runs NOTIFY shard_map_changed after
   * switching a shard, and every process reloads within milliseconds. The
   * periodic refresh stays as the fallback if this connection drops.
   */
  private async listen(): Promise<void> {
    try {
      const c = new Client({ connectionString: config.CATALOG_URL, application_name: 'scale-hub:map-listener' });
      c.on('notification', () => {
        this.load().catch(err => logger.warn('Shard map reload failed', { error: (err as Error).message }));
      });
      c.on('error', err => {
        logger.warn('Shard map listener lost; retrying in 5 s', { error: err.message });
        this.listener = null;
        setTimeout(() => void this.listen(), 5000).unref();
      });
      await c.connect();
      await c.query('LISTEN shard_map_changed');
      this.listener = c;
    } catch (err) {
      logger.warn('Shard map listener failed; retrying in 5 s', { error: (err as Error).message });
      setTimeout(() => void this.listen(), 5000).unref();
    }
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    void this.listener?.end().catch(() => undefined);
    this.listener = null;
  }

  route(shardKey: string): ShardTarget {
    const logicalShard = logicalShardFor(shardKey);
    const entry = this.map.get(logicalShard);
    if (!entry) throw unavailable('Shard map not loaded');
    // MIGRATING shards keep serving from their current node; the node itself
    // refuses writes during the short freeze (SH002 → 503).
    if (entry.state === 'READ_ONLY') throw unavailable(`Logical shard ${logicalShard} is read-only; retry shortly`);
    return { logicalShard, nodeId: entry.nodeId, pool: nodePool(entry.nodeId) };
  }

  /**
   * Runs a transaction on the node that owns `shardKey`. If that node
   * rejects the row with WRONG_SHARD (stale map), reload the map and retry
   * once on the new owner.
   */
  async tx<T>(shardKey: string, fn: (client: PoolClient, target: ShardTarget) => Promise<T>): Promise<T> {
    const first = this.route(shardKey);
    try {
      return await withTx(first.pool, c => fn(c, first));
    } catch (err) {
      if (!isWrongShard(err)) throw err;
      logger.warn('WRONG_SHARD from node; reloading shard map', { logicalShard: first.logicalShard, nodeId: first.nodeId });
      await this.load();
      const second = this.route(shardKey);
      return withTx(second.pool, c => fn(c, second));
    }
  }

  /** Read on the owning node (no transaction). */
  async query<R extends object>(shardKey: string, sql: string, params: unknown[]): Promise<R[]> {
    const first = this.route(shardKey);
    const { rows } = await first.pool.query(sql, params);
    if (rows.length > 0 || Date.now() - this.loadedAt < 1000) return rows as R[];
    // Nothing found: maybe the shard just moved and our map is stale. Reload
    // once; if the owner changed, ask the new node.
    await this.load();
    const second = this.route(shardKey);
    if (second.nodeId === first.nodeId) return rows as R[];
    return (await second.pool.query(sql, params)).rows as R[];
  }
}

export const shardRouter = new ShardRouter();
