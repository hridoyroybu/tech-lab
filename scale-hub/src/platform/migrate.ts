import fs from 'fs';
import path from 'path';
import { Client, Pool } from 'pg';
import { config, LOGICAL_SHARDS } from '../config';
import { catalog, nodeCount, nodePool, withTx } from './db';
import { logger } from '../lib/logger';

const MIGRATIONS_DIR = path.resolve(__dirname, '../../migrations');
const MIGRATION_LOCK = 72_420_000; // pg advisory lock id (scale-hub migrations)

/** Creates the catalog database on its server if it doesn't exist yet. */
async function ensureCatalogDatabase(): Promise<void> {
  const url = new URL(config.CATALOG_URL);
  const dbName = decodeURIComponent(url.pathname.slice(1));
  if (!/^[a-z_][a-z0-9_]*$/.test(dbName)) throw new Error(`Unsafe catalog database name: ${dbName}`);
  url.pathname = '/postgres';
  const admin = new Client({ connectionString: url.toString() });
  await admin.connect();
  try {
    const { rowCount } = await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (!rowCount) {
      // CREATE DATABASE can't run in a transaction or take parameters.
      await admin.query(`CREATE DATABASE ${dbName}`).catch((err: { code?: string }) => {
        if (err.code !== '42P04') throw err; // created concurrently by another process
      });
      logger.info('Created catalog database', { dbName });
    }
  } finally {
    await admin.end();
  }
}

async function applyMigrations(pool: Pool, kind: 'catalog' | 'shard', label: string): Promise<void> {
  const dir = path.join(MIGRATIONS_DIR, kind);
  const files = fs.readdirSync(dir).filter(f => f.endsWith('.sql')).sort();
  await withTx(pool, async client => {
    // Serialise concurrent migrators (several replicas booting at once).
    await client.query('SELECT pg_advisory_xact_lock($1)', [MIGRATION_LOCK]);
    await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
      name text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
    const { rows } = await client.query<{ name: string }>('SELECT name FROM schema_migrations');
    const done = new Set(rows.map(r => r.name));
    for (const file of files) {
      if (done.has(file)) continue;
      await client.query(fs.readFileSync(path.join(dir, file), 'utf8'));
      await client.query('INSERT INTO schema_migrations (name) VALUES ($1)', [file]);
      logger.info('Migration applied', { db: label, file });
    }
  });
}

/** Seeds 64 logical shards spread evenly over the configured nodes (first run only). */
async function seedShardMap(): Promise<void> {
  const nodes = nodeCount();
  await withTx(catalog(), async client => {
    await client.query('LOCK TABLE shard_map IN EXCLUSIVE MODE');
    const { rows } = await client.query<{ n: string }>('SELECT count(*) AS n FROM shard_map');
    if (Number(rows[0]?.n) > 0) return;
    const values: string[] = [];
    for (let l = 0; l < LOGICAL_SHARDS; l++) values.push(`(${l}, ${Math.floor((l * nodes) / LOGICAL_SHARDS)})`);
    await client.query(`INSERT INTO shard_map (logical_shard, node_id) VALUES ${values.join(',')}`);
    logger.info('Shard map seeded', { logicalShards: LOGICAL_SHARDS, nodes });
  });
}

/** Makes each node's owned_shards match the catalog map. */
async function syncOwnedShards(): Promise<void> {
  // A shard move manages owned_shards itself (INCOMING/FROZEN); don't undo it.
  const active = await catalog().query(
    `SELECT 1 FROM shard_moves WHERE status IN ('REQUESTED', 'COPYING', 'FROZEN', 'SWITCHED') LIMIT 1`);
  if (active.rowCount) {
    logger.warn('Shard move in progress; skipping owned_shards sync');
    return;
  }
  const { rows } = await catalog().query<{ logical_shard: number; node_id: number }>(
    'SELECT logical_shard, node_id FROM shard_map',
  );
  for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
    const owned = rows.filter(r => r.node_id === nodeId).map(r => r.logical_shard);
    await withTx(nodePool(nodeId), async client => {
      await client.query('DELETE FROM owned_shards WHERE NOT (logical_shard = ANY($1::smallint[]))', [owned]);
      await client.query(
        'INSERT INTO owned_shards (logical_shard) SELECT unnest($1::smallint[]) ON CONFLICT DO NOTHING',
        [owned],
      );
    });
    logger.info('owned_shards synced', { nodeId, logicalShards: owned.length });
  }
}

export async function migrateAll(): Promise<void> {
  await ensureCatalogDatabase();
  await applyMigrations(catalog(), 'catalog', 'catalog');
  for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
    await applyMigrations(nodePool(nodeId), 'shard', `node${nodeId}`);
  }
  await seedShardMap();
  await syncOwnedShards();
}
