import dotenv from 'dotenv';
dotenv.config();

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

export const config = Object.freeze({
  PORT: parseInt(process.env['PORT'] ?? '3100', 10),

  // PostgreSQL
  DATABASE_URL: requireEnv('DATABASE_URL'),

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
});
