import dotenv from 'dotenv';
dotenv.config();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const config = Object.freeze({
  PORT: parseInt(process.env['PORT'] ?? '3100', 10),
  NODE_ENV: process.env['NODE_ENV'] ?? 'development',
  LOG_LEVEL: process.env['LOG_LEVEL'] ?? 'info',

  // PostgreSQL
  DATABASE_URL: requireEnv('DATABASE_URL'),
  // Run pending migrations when the API boots. Safe with several replicas
  // (migrations take a Postgres advisory lock). Set to "false" if you run
  // `npm run migrate` / `npm run migrate:prod` as a separate step.
  MIGRATE_ON_BOOT: (process.env['MIGRATE_ON_BOOT'] ?? 'true') !== 'false',

  // Redis
  REDIS_URL: process.env['REDIS_URL'] ?? 'redis://localhost:6379',

  // Gateway security
  GATEWAY_HMAC_SECRET: requireEnv('GATEWAY_HMAC_SECRET'),
  GATEWAY_TIMESTAMP_TOLERANCE: parseInt(process.env['GATEWAY_TIMESTAMP_TOLERANCE'] ?? '30', 10),

  // File upload
  MAX_FILE_SIZE: parseInt(process.env['MAX_FILE_SIZE'] ?? '52428800', 10), // 50 MB
  UPLOAD_DIR: process.env['UPLOAD_DIR'] ?? './uploads',
  PROCESSED_DIR: process.env['PROCESSED_DIR'] ?? './processed',

  // Worker
  WORKER_CONCURRENCY: parseInt(process.env['WORKER_CONCURRENCY'] ?? '3', 10),

  // Graceful shutdown: how long to wait for in-flight requests before exiting.
  SHUTDOWN_TIMEOUT_MS: parseInt(process.env['SHUTDOWN_TIMEOUT_MS'] ?? '15000', 10),
});
