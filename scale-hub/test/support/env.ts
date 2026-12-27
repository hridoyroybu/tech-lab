/** Made-up settings for the tests. Import this file before anything from src/. */
import { pgUrl, redisUrl } from '../../../test-support/stack';

export const TEST_DBS = ['scale_catalog_test', 'scale_shard0_test', 'scale_shard1_test'] as const;

Object.assign(process.env, {
  LOG_LEVEL: process.env['TEST_LOGS'] ? 'info' : 'silent',
  CATALOG_URL: pgUrl(TEST_DBS[0]),
  SHARD_NODE_URLS: [pgUrl(TEST_DBS[1]), pgUrl(TEST_DBS[2])].join(','),
  REPLICA_URLS: '',
  CACHE_REDIS_URL: redisUrl('scale-hub'),
  GATEWAY_HMAC_SECRET: 'test-secret',
  REQUIRE_GATEWAY: 'true',
  CHAOS_ENABLED: 'true',
  PSP_TIMEOUT_MS: '300',
  RECONCILE_GRACE_MS: '1',
  RECONCILE_MAX_ATTEMPTS: '3',
  BREAKER_FAILURES: '5',
});
