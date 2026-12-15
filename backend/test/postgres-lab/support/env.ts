// Must be the FIRST import of every PostgreSQL lab integration / functional
// test file: config.ts reads these variables once, when it is first loaded.
//
// Tests always run against a separate database (default: techlab_test on the
// dev Postgres at 127.0.0.1:5432). They reset the lab tables, so pointing them
// at your dev database would wipe your data — testDatabaseUrl() refuses any
// database whose name does not contain "test".

const user = process.env['POSTGRES_USER'] ?? 'dataflow';
const password = process.env['POSTGRES_PASSWORD'] ?? 'dataflow_secret';

export const TEST_DATABASE_URL =
  process.env['PGLAB_TEST_DATABASE_URL']
  ?? `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@127.0.0.1:5432/techlab_test`;

const dbName = new URL(TEST_DATABASE_URL).pathname.slice(1);
if (!/test/i.test(dbName)) {
  throw new Error(
    `Refusing to run PostgreSQL lab tests against database "${dbName}": its name must contain "test" ` +
    '(the tests delete and reload all lab data).');
}

process.env['POSTGRES_LAB_DATABASE_URL'] = TEST_DATABASE_URL;
process.env['NODE_ENV'] ??= 'test';

// config.ts requires these at load time. Tests never call Cognito, so
// placeholders are enough. They are set before dotenv runs, so the real
// values in backend/.env are not used by tests at all.
for (const [key, value] of Object.entries({
  COGNITO_REGION: 'test-region-1',
  COGNITO_USER_POOL_ID: 'test-region-1_TEST',
  COGNITO_DOMAIN: 'test-domain',
  COGNITO_CLIENT_ID: 'test-client',
  FRONTEND_URL: 'http://localhost:4200',
  JWT_ISSUER: 'https://issuer.test.invalid/test-region-1_TEST',
})) {
  process.env[key] ??= value;
}
