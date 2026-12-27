import { Client } from 'pg';
import { freshDatabases, pgUrl, redisUrl } from '../../../test-support/stack';
import { AppConfig } from '../../src/config/app-config';
import { DatabaseService } from '../../src/database/database.service';
import { Migrator } from '../../src/database/migrator';

/** One database for the catalog and one per shard, on the shared test server. */
const TEST_DBS = ['inventory_catalog_test', 'inventory_shard0_test', 'inventory_shard1_test'] as const;

export const ADMIN = 'admin@inventory.test';
export const VIEWER = 'viewer@inventory.test';

export const testEnv: NodeJS.ProcessEnv = {
  NODE_ENV: 'test',
  CATALOG_URL: pgUrl(TEST_DBS[0]),
  SHARD_URLS: [pgUrl(TEST_DBS[1]), pgUrl(TEST_DBS[2])].join(','),
  REDIS_URL: redisUrl('inventory-hub'),
  GATEWAY_HMAC_SECRET: 'test-secret',
  INVENTORY_ADMIN_EMAILS: ADMIN,
  INSTANCE_NAME: 'test',
  DB_POOL_SIZE: '12',
};

export function testConfig(overrides: NodeJS.ProcessEnv = {}): AppConfig { return new AppConfig({ ...testEnv, ...overrides }); }

/** Creates empty test databases with the real tables. */
export async function prepareDatabases(): Promise<void> {
  await freshDatabases(Client, ...TEST_DBS);
  const databases = new DatabaseService(testConfig());
  await new Migrator(databases).run();
  await databases.onModuleDestroy();
}
