/**
 * Made-up settings for tests that load src/config.ts, which stops at startup
 * when a required one is missing. Import this file before anything from src/.
 * Values set here win over backend/.env, so tests never use your real login
 * settings and also run where there is no .env (GitHub Actions).
 */
Object.assign(process.env, {
  COGNITO_REGION: 'eu-test-1',
  COGNITO_USER_POOL_ID: 'eu-test-1_example',
  COGNITO_CLIENT_ID: 'test-client',
  COGNITO_DOMAIN: 'test-domain',
  FRONTEND_URL: 'http://localhost:4200',
  JWT_ISSUER: 'https://issuer.example.test',
});

export {};
