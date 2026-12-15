// Test database helpers for the PostgreSQL lab.
// Import './env' before this file (and before anything from src/).
import { after, test, type TestContext } from 'node:test';
import { Client } from 'pg';
import { TEST_DATABASE_URL } from './env';

/** In CI the database must be there: a missing one fails instead of skipping. */
const REQUIRE_DB = process.env['PGLAB_REQUIRE_DB'] === '1';

let ready: Promise<string | null> | null = null;

/**
 * Creates the test database if it does not exist yet and checks it answers.
 * Resolves to null when ready, or to the reason it is not.
 */
function prepare(): Promise<string | null> {
  ready ??= (async () => {
    const target = new URL(TEST_DATABASE_URL);
    const dbName = target.pathname.slice(1);
    const admin = new URL(TEST_DATABASE_URL);
    admin.pathname = '/postgres';
    const client = new Client({ connectionString: admin.toString(), connectionTimeoutMillis: 2000 });
    try {
      await client.connect();
      const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
      if (!exists.rowCount) {
        // Identifier cannot be a bind parameter; the name was checked to be a plain "…test…" name.
        if (!/^[A-Za-z0-9_]+$/.test(dbName)) return `unsafe test database name "${dbName}"`;
        await client.query(`CREATE DATABASE "${dbName}"`);
      }
      return null;
    } catch (err) {
      return `PostgreSQL not reachable at ${target.host} (${(err as Error).message}). ` +
        'Start it with "docker compose up -d postgres".';
    } finally {
      await client.end().catch(() => undefined);
    }
  })();
  return ready;
}

/**
 * Like node:test's test(), but skips (or fails in CI) when there is no
 * test database, and loads fresh sample data before the test body runs.
 */
export function dbTest(name: string, fn: (t: TestContext) => Promise<void>, opts: { fresh?: 'sample' | 'empty' | false } = {}): void {
  test(name, async (t) => {
    const reason = await prepare();
    if (reason) {
      if (REQUIRE_DB) throw new Error(reason);
      t.skip(reason);
      return;
    }
    const lab = await import('../../../src/lib/postgres-lab');
    const fresh = opts.fresh ?? 'sample';
    if (fresh === 'sample') await lab.resetPostgresLab();
    else if (fresh === 'empty') await lab.clearPostgresLab();
    await fn(t);
  });
}

/** Runs a read-only query on the test database (for assertions). */
export async function sql<T extends Record<string, unknown> = Record<string, unknown>>(
  text: string, params: unknown[] = [],
): Promise<T[]> {
  const lab = await import('../../../src/lib/postgres-lab');
  const r = await lab.getPostgresLabPool().query(text, params);
  return r.rows as T[];
}

/** Closes the lab pool after the file's tests so the process can exit. */
export function closePoolAfterAll(): void {
  after(async () => {
    if (await prepare()) return;
    const lab = await import('../../../src/lib/postgres-lab');
    await lab.getPostgresLabPool().end().catch(() => undefined);
  });
}
