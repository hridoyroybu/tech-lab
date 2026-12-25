import os from 'node:os';

/** One program, three jobs: answer requests, do background work, or create the tables. */
export type Role = 'api' | 'worker' | 'migrate';

export interface ShardConfig {
  id: number;
  primaryUrl: string;
  /** Read-only copy. Null = no copy; reads use the primary. */
  replicaUrl: string | null;
}

/**
 * All settings in one typed object, read from the environment once at start-up.
 * Missing required settings stop the service immediately instead of failing
 * later on the first request.
 */
export class AppConfig {
  readonly role: Role;
  readonly port: number;
  readonly catalogUrl: string;
  readonly shards: ShardConfig[];
  readonly redisUrl: string | null;
  readonly gatewaySecret: string;
  readonly gatewayToleranceSeconds = 300;
  readonly adminEmails: ReadonlySet<string>;
  /** Container id in Docker, so the UI can show which copy answered. */
  readonly instance: string;
  readonly poolSize: number;

  constructor(env: NodeJS.ProcessEnv = process.env) {
    this.role = (env['ROLE'] as Role | undefined) ?? 'api';
    this.port = Number(env['PORT'] ?? 3400);
    this.catalogUrl = required(env, 'CATALOG_URL');
    const primaries = list(required(env, 'SHARD_URLS'));
    const replicas = (env['REPLICA_URLS'] ?? '').split(',').map(s => s.trim());
    this.shards = primaries.map((primaryUrl, id) => ({ id, primaryUrl, replicaUrl: replicas[id] || null }));
    this.redisUrl = env['REDIS_URL'] || null;
    this.gatewaySecret = required(env, 'GATEWAY_HMAC_SECRET');
    this.adminEmails = new Set(list(env['INVENTORY_ADMIN_EMAILS'] ?? '').map(e => e.toLowerCase()));
    this.instance = env['INSTANCE_NAME'] ?? os.hostname();
    this.poolSize = Number(env['DB_POOL_SIZE'] ?? 8);
  }
}

function required(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function list(value: string): string[] {
  return value.split(',').map(s => s.trim()).filter(Boolean);
}
