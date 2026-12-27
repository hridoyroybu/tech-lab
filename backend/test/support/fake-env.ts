/**
 * Made-up settings for tests that load src/config.ts. Import this file before
 * anything from src/. Values set here win over backend/.env, so tests never use
 * your real settings and also run where there is no .env (GitHub Actions).
 */
import './no-internet';
import { pgUrl, redisUrl } from '../../../test-support/stack';

Object.assign(process.env, {
  LOG_LEVEL: 'error',
  COGNITO_REGION: 'eu-test-1',
  COGNITO_USER_POOL_ID: 'eu-test-1_example',
  COGNITO_CLIENT_ID: 'test-client',
  COGNITO_CLIENT_SECRET: 'test-client-secret',
  COGNITO_DOMAIN: 'test-domain',
  FRONTEND_URL: 'http://localhost:4200',
  JWT_ISSUER: 'https://issuer.example.test',
  GATEWAY_HMAC_SECRET: 'test-secret',
  AWS_REGION: 'eu-test-1',
  AWS_ACCESS_KEY_ID: 'test',
  AWS_SECRET_ACCESS_KEY: 'test',
  DYNAMODB_TABLE_NAME: 'test-table',
  S3_BUCKET_NAME: 'test-bucket',
  VAPID_PUBLIC_KEY: '',
  VAPID_PRIVATE_KEY: '',
  REDIS_URL: redisUrl('backend'),
  POSTGRES_LAB_DATABASE_URL: pgUrl('test'),
});
