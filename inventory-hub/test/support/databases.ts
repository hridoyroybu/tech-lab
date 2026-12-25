import { Client } from 'pg';
import { AppConfig } from '../../src/config/app-config';
import { DatabaseService } from '../../src/database/database.service';
import { Migrator } from '../../src/database/migrator';

/**
 * Tests use real PostgreSQL, in databases of their own called "inventory_test".
 * The ports belong to the Docker Compose profile "inventory".
 */
const TEST_DB = 'inventory_test';
const PASSWORD = process.env['INVENTORY_PG_PASSWORD'] ?? 'inventory_secret';
const SERVERS = (process.env['INVENTORY_TEST_SERVERS'] ?? '127.0.0.1:5450,127.0.0.1:5451,127.0.0.1:5452').split(',');

const url = (server: string, database: string) => `postgresql://inventory:${PASSWORD}@${server}/${database}`;

export const ADMIN = 'admin@inventory.test';
export const VIEWER = 'viewer@inventory.test';

export const testEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  CATALOG_URL: url(SERVERS[0]!, TEST_DB),
  SHARD_URLS: SERVERS.slice(1).map(s => url(s, TEST_DB)).join(','),
  REDIS_URL: process.env['INVENTORY_TEST_REDIS_URL'] ?? 'redis://127.0.0.1:6391/1',
  GATEWAY_HMAC_SECRET: 'test-secret',
  INVENTORY_ADMIN_EMAILS: ADMIN,
  INSTANCE_NAME: 'test',
  DB_POOL_SIZE: '12',
};

export function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig { return new AppConfig({ ...testEnv, ...overrides }); }

/** Creates the test databases when they don't exist yet, and their tables. */
export async function prepareDatabases(): Promise<void> {
  for (const server of SERVERS) {
    const client = new Client({ connectionString: url(server, 'inventory'), connectionTimeoutMillis: 3000 });
    try {
      await client.connect();
    } catch (err) {
      throw new Error(`No database at ${server}. Start it with: docker compose --profile inventory up -d`, { cause: err });
    }
    const { rowCount } = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [TEST_DB]);
    if (!rowCount) await client.query(`CREATE DATABASE ${TEST_DB}`);
    await client.end();
  }
  const databases = new DatabaseService(testConfig());
  await new Migrator(databases).run();
  await databases.onModuleDestroy();
}
