import dotenv from 'dotenv';
import { logger } from './lib/logger';
dotenv.config();

/** Read an env var and fail fast at boot if missing — better than discovering it on the first request. */
function require_env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

/**
 * Shared secret used to sign requests forwarded to DataFlowHub. It must match
 * DataFlowHub's GATEWAY_HMAC_SECRET. In production a missing secret is a
 * startup error; in development we fall back to a known value but say so.
 */
function gatewaySecret(): string {
  const value = process.env['GATEWAY_HMAC_SECRET'];
  if (value) return value;
  if (process.env['NODE_ENV'] === 'production') {
    throw new Error('Missing required environment variable: GATEWAY_HMAC_SECRET');
  }
  logger.warn('[config] GATEWAY_HMAC_SECRET not set — using an insecure development default');
  return 'dev-secret-change-in-prod';
}

/**
 * Secrets for the local lab services: scale-hub (/scale) and inventory-hub
 * (/inventory). Each has its own. Not set in production → the route is
 * disabled. In development a known default matches docker-compose.yml.
 */
function labSecret(name: string, devDefault: string): string | null {
  const value = process.env[name];
  if (value) return value;
  return process.env['NODE_ENV'] === 'production' ? null : devDefault;
}

const COGNITO_REGION      = require_env('COGNITO_REGION');
const COGNITO_USER_POOL_ID = require_env('COGNITO_USER_POOL_ID');
const COGNITO_DOMAIN      = require_env('COGNITO_DOMAIN');

export const config = Object.freeze({
  PORT:                  parseInt(process.env['PORT'] ?? '3000', 10),
  COGNITO_REGION,
  COGNITO_USER_POOL_ID,
  COGNITO_CLIENT_ID:     require_env('COGNITO_CLIENT_ID'),
  COGNITO_CLIENT_SECRET: process.env['COGNITO_CLIENT_SECRET'] ?? null,
  COGNITO_DOMAIN,
  FRONTEND_URL:          require_env('FRONTEND_URL'),
  JWT_ISSUER:            require_env('JWT_ISSUER'),
  JWKS_URI:         `https://cognito-idp.${COGNITO_REGION}.amazonaws.com/${COGNITO_USER_POOL_ID}/.well-known/jwks.json`,
  TOKEN_ENDPOINT:   `https://${COGNITO_DOMAIN}.auth.${COGNITO_REGION}.amazoncognito.com/oauth2/token`,
  // AWS — optional; only required when DynamoDB / S3 features are used
  AWS_REGION:            process.env['AWS_REGION'] ?? null,
  AWS_ACCESS_KEY_ID:     process.env['AWS_ACCESS_KEY_ID'] ?? null,
  AWS_SECRET_ACCESS_KEY: process.env['AWS_SECRET_ACCESS_KEY'] ?? null,
  DYNAMODB_TABLE_NAME:   process.env['DYNAMODB_TABLE_NAME'] ?? null,
  S3_BUCKET_NAME:        process.env['S3_BUCKET_NAME'] ?? null,
  DATAFLOW_HUB_URL:      process.env['DATAFLOW_HUB_URL'] ?? 'http://localhost:3100',
  GATEWAY_HMAC_SECRET:   gatewaySecret(),
  SCALE_HUB_URL:         process.env['SCALE_HUB_URL'] ?? 'http://localhost:3200',
  SCALE_HMAC_SECRET:     labSecret('SCALE_HMAC_SECRET', 'dev-scale-hmac-secret'),
  INVENTORY_HUB_URL:     process.env['INVENTORY_HUB_URL'] ?? 'http://localhost:3400',
  INVENTORY_HMAC_SECRET: labSecret('INVENTORY_HMAC_SECRET', 'dev-inventory-hmac-secret'),
  POSTGRES_LAB_DATABASE_URL:
    process.env['POSTGRES_LAB_DATABASE_URL']
    ?? process.env['DATABASE_URL']
    ?? 'postgresql://dataflow:dataflow_secret@localhost:5432/dataflow_hub',
});
