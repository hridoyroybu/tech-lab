/* Starts the real backend for Playwright E2E tests, pointed at the TEST database.
 *
 *   npm run e2e:server            (Playwright starts this itself — see frontend/playwright.e2e.config.ts)
 *
 * - Login stays exactly as in production: Cognito settings come from backend/.env
 *   and every /api call is verified against Cognito. Nothing is bypassed.
 * - Only the PostgreSQL lab database is swapped: POSTGRES_LAB_DATABASE_URL is set
 *   to the test database (default techlab_test), which is created if missing.
 *   A database whose name does not contain "test" is refused, because E2E tests
 *   reset and clear all lab data.
 */
import { Client } from 'pg';

const user = process.env['POSTGRES_USER'] ?? 'dataflow';
const password = process.env['POSTGRES_PASSWORD'] ?? 'dataflow_secret';
const url = process.env['PGLAB_TEST_DATABASE_URL']
  ?? `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:5432/techlab_test`;

async function main(): Promise<void> {
  const dbName = new URL(url).pathname.slice(1);
  if (!/test/i.test(dbName) || !/^[A-Za-z0-9_]+$/.test(dbName)) {
    throw new Error(`Refusing to start the E2E backend on database "${dbName}": use a plain name that contains "test".`);
  }

  const admin = new URL(url);
  admin.pathname = '/postgres';
  const client = new Client({ connectionString: admin.toString(), connectionTimeoutMillis: 3000 });
  try {
    await client.connect();
  } catch (err) {
    throw new Error(`PostgreSQL is not reachable (${(err as Error).message}). Start it: docker compose up -d postgres`);
  }
  try {
    const exists = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [dbName]);
    if (!exists.rowCount) await client.query(`CREATE DATABASE "${dbName}"`);
  } finally {
    await client.end();
  }

  process.env['POSTGRES_LAB_DATABASE_URL'] = url;
  process.env['PORT'] ??= '3000';
  // ci.mjs passes a throwaway Redis; otherwise the usual REDIS_URL / localhost applies.
  if (process.env['TEST_REDIS_URL']) process.env['REDIS_URL'] = process.env['TEST_REDIS_URL'];
  console.log(`[e2e-server] PostgreSQL lab → database "${dbName}" (login: real Cognito from backend/.env)`);
  // Loaded only now, so config.ts sees the test database URL.
  require('../src/index');
}

main().catch(err => {
  console.error(`[e2e-server] ${(err as Error).message}`);
  process.exit(1);
});
