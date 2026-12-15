/**
 * scale-hub configuration (env only; no dotenv — compose provides env).
 *
 * Shard nodes are physical Postgres servers. The 64 *logical* shards are
 * mapped onto them by the `shard_map` table in the catalog database.
 */
function list(name: string, fallback: string): string[] {
  return (process.env[name] ?? fallback).split(',').map(s => s.trim()).filter(Boolean);
}
function int(name: string, fallback: number): number {
  const v = Number(process.env[name]);
  return Number.isFinite(v) && v > 0 ? v : fallback;
}

export const config = {
  NODE_ENV: process.env['NODE_ENV'] ?? 'development',
  LOG_LEVEL: process.env['LOG_LEVEL'] ?? 'info',
  PORT: int('PORT', 3200),

  /** One URL per physical shard node, in node-id order (node 0, node 1, …). */
  SHARD_NODE_URLS: list('SHARD_NODE_URLS', 'postgresql://scale:scale_secret@127.0.0.1:5440/scale_shard,postgresql://scale:scale_secret@127.0.0.1:5441/scale_shard'),
  /** Catalog DB (shard map). Lives on node 0's server in slice 1 (ADR-008). */
  // Read replica per shard node, same order as SHARD_NODE_URLS; empty = none.
  REPLICA_URLS: (process.env['REPLICA_URLS'] ?? '').split(',').map(s => s.trim()),
  // Cache lab (Redis, cache-aside). Empty = caching off.
  CACHE_REDIS_URL: process.env['CACHE_REDIS_URL'] ?? '',
  // Network-fault lab: toxiproxy admin API. Empty = lab off.
  TOXIPROXY_URL: process.env['TOXIPROXY_URL'] ?? '',
  // Client-side cap on any one query: a silent network (blackhole) fails in
  // this time instead of hanging the request forever.
  QUERY_TIMEOUT_MS: Number(process.env['QUERY_TIMEOUT_MS'] ?? 5000),
  // Files lab (S3-compatible object store + CDN, compose profile "files"). Empty FILES_S3_URL = lab off.
  FILES_S3_URL: process.env['FILES_S3_URL'] ?? '',
  FILES_PUBLIC_S3_URL: process.env['FILES_PUBLIC_S3_URL'] ?? '',
  FILES_S3_ACCESS_KEY: process.env['FILES_S3_ACCESS_KEY'] ?? 'scalelab',
  FILES_S3_SECRET_KEY: process.env['FILES_S3_SECRET_KEY'] ?? 'scalelab-dev-secret',
  FILES_BUCKET: process.env['FILES_BUCKET'] ?? 'scale-files',
  FILES_CDN_PUBLIC_URL: process.env['FILES_CDN_PUBLIC_URL'] ?? 'http://127.0.0.1:8090',
  CATALOG_URL: process.env['CATALOG_URL'] ?? 'postgresql://scale:scale_secret@127.0.0.1:5440/scale_catalog',
  /** Pool size per shard node, per process. Small on purpose (laptop). */
  POOL_MAX: int('POOL_MAX', 5),

  PSP_URL: process.env['PSP_URL'] ?? 'http://127.0.0.1:3300',
  /** How long the API waits for the PSP before the outcome becomes UNKNOWN. */
  PSP_TIMEOUT_MS: int('PSP_TIMEOUT_MS', 2000),

  /** Reconciler: how often it runs and how old a stuck payment must be. */
  RECONCILE_INTERVAL_MS: int('RECONCILE_INTERVAL_MS', 5000),
  RECONCILE_GRACE_MS: int('RECONCILE_GRACE_MS', 8000),
  RECONCILE_MAX_ATTEMPTS: int('RECONCILE_MAX_ATTEMPTS', 3),

  /** Re-read the shard map this often even without a WRONG_SHARD signal. */
  SHARD_MAP_REFRESH_MS: int('SHARD_MAP_REFRESH_MS', 30_000),

  /** Slice 2 event pipeline (Redpanda, Kafka protocol). */
  KAFKA_BROKERS: list('KAFKA_BROKERS', '127.0.0.1:9092'),
  EVENTS_TOPIC: process.env['EVENTS_TOPIC'] ?? 'payments.events',
  DLQ_TOPIC: process.env['DLQ_TOPIC'] ?? 'payments.events.dlq',
  /** Relay polls each shard's outbox this often when it is empty. */
  RELAY_INTERVAL_MS: int('RELAY_INTERVAL_MS', 500),
  RELAY_BATCH: int('RELAY_BATCH', 100),
  /** Published outbox rows / inbox rows are deleted after this many hours. */
  EVENTS_KEEP_HOURS: int('EVENTS_KEEP_HOURS', 24),

  /** Gateway (backend /scale route) signs requests with this secret (HMAC v2). */
  GATEWAY_HMAC_SECRET: process.env['GATEWAY_HMAC_SECRET'] ?? (process.env['NODE_ENV'] === 'production' ? '' : 'dev-scale-hmac-secret'),
  /** true = reject unsigned requests. false (dev) = unsigned direct calls allowed on 127.0.0.1 for drills/load tests. */
  REQUIRE_GATEWAY: process.env['REQUIRE_GATEWAY'] === 'true',
  GATEWAY_TOLERANCE_S: int('GATEWAY_TOLERANCE_S', 30),
  /** On SIGTERM: keep serving (readiness 503) this long so the load balancer stops sending first. */
  DRAIN_DELAY_MS: int('DRAIN_DELAY_MS', 3000),

  /** Overload protection (slice 5), per API replica. */
  MAX_INFLIGHT: int('MAX_INFLIGHT', 64),
  /** Reads are shed once in-flight reaches this share of MAX_INFLIGHT (writes get the rest). */
  READ_SHARE: Number(process.env['READ_SHARE'] ?? 0.75),
  PSP_MAX_INFLIGHT: int('PSP_MAX_INFLIGHT', 16),
  BREAKER_FAILURES: int('BREAKER_FAILURES', 5),
  BREAKER_COOLDOWN_MS: int('BREAKER_COOLDOWN_MS', 5000),
  /** HAProxy stats CSV, shown on GET /admin/load. */
  LB_STATS_URL: process.env['LB_STATS_URL'] ?? '',

  /** Enables fault-injection hooks (e.g. crash after PSP call). Dev only. */
  CHAOS_ENABLED: process.env['CHAOS_ENABLED'] === 'true',
  SHUTDOWN_TIMEOUT_MS: int('SHUTDOWN_TIMEOUT_MS', 15_000),
};

export const LOGICAL_SHARDS = 64;
