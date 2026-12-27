// ONE list of test jobs, used by both:
//   - your machine       npm test, npm run test:integration, npm run test:all … (package.json)
//   - GitHub Actions     node scripts/ci/ci.mjs run <job>
// so the two can never drift apart. Change a step here and both follow.
//
// Step fields:
//   name      shown in logs and in the summary
//   cwd       folder (relative to the repo root)
//   run       shell command
//   kind      'unit' | 'integration' | 'ui' | 'online' | 'e2e' | 'aws': a test step, picked with --only=<kind>
//   stack     true → needs the throwaway PostgreSQL and Redis (docker-compose.test.yml)
//   install   true → dependency install: always in CI, on your machine only with --install
//   ciOnly    true → skipped on your machine (e.g. would overwrite your real files)
//   localRun  a different command for your machine
//
// Job fields: localOnly (never on GitHub).

/** @typedef {'unit'|'integration'|'ui'|'online'|'e2e'|'aws'} Kind */
/** @typedef {{ name: string, cwd: string, run: string, kind?: Kind, stack?: boolean, install?: boolean, ciOnly?: boolean, localRun?: string }} Step */
/** @typedef {{ id: string, title: string, steps: Step[], localOnly?: boolean }} Job */

/** Every backend service is tested in the same way. @returns {Job} */
const service = (name) => ({
  id: name,
  title: `${name}: types, unit tests, integration tests, build`,
  steps: [
    { name: 'install', cwd: name, run: 'npm ci', install: true },
    { name: 'types', cwd: name, run: 'npm run typecheck' },
    { name: 'unit tests', cwd: name, run: 'npm run test:unit', kind: 'unit' },
    { name: 'integration tests', cwd: name, run: 'npm run test:integration', kind: 'integration', stack: true },
    { name: 'build', cwd: name, run: 'npm run build' },
  ],
});

/** @type {Step[]} */
const frontendSetup = [
  // The real environment files are git-ignored; GitHub builds with the template.
  // Never on your machine: it would overwrite your real files.
  { name: 'environment files from the template', cwd: 'frontend/src/environments', ciOnly: true,
    run: 'cp env.example.ts environment.ts && cp env.example.ts environment.prod.ts' },
  { name: 'install', cwd: 'frontend', run: 'npm ci', install: true },
];
/** @type {Step} */
const browser = { name: 'browser', cwd: 'frontend', run: 'npx playwright install --with-deps chromium', localRun: 'npx playwright install chromium' };

/** @type {Job[]} */
export const JOBS = [
  service('backend'),
  service('dataflow-hub'),
  service('scale-hub'),
  service('inventory-hub'),
  {
    id: 'frontend',
    title: 'frontend: types, unit tests, build',
    steps: [
      ...frontendSetup,
      { name: 'types of the tests', cwd: 'frontend', run: 'npm run typecheck' },
      { name: 'unit tests', cwd: 'frontend', run: 'npm run test:unit -- --ci', kind: 'unit' },
      { name: 'build', cwd: 'frontend', run: 'npx ng build --configuration production --output-path dist-ci', localRun: 'npx ng build --configuration ui-test --output-path dist-ci' },
    ],
  },
  {
    id: 'frontend-ui',
    title: 'frontend: browser tests of every lab, with a fake backend',
    steps: [...frontendSetup, browser, { name: 'browser tests', cwd: 'frontend', run: 'npm run test:ui', kind: 'ui' }],
  },
  {
    id: 'frontend-online',
    title: 'frontend: browser tests of the online version (GitHub Pages)',
    steps: [...frontendSetup, browser, { name: 'browser tests, online version', cwd: 'frontend', run: 'npm run test:online', kind: 'online' }],
  },
  {
    id: 'compose',
    title: 'docker compose files are valid',
    steps: [
      { name: 'env files named in the compose files', cwd: '.', ciOnly: true, run: 'touch backend/.env dataflow-hub/.env' },
      { name: 'dev', cwd: '.', run: 'docker compose -f docker-compose.yml --profile scale --profile inventory --profile files --profile loadtest config -q' },
      { name: 'prod', cwd: '.', run: 'docker compose -f docker-compose.prod.yml config -q' },
      { name: 'test', cwd: '.', run: 'docker compose -f docker-compose.test.yml config -q' },
    ],
  },
  // Needs YOUR login (Google / Cognito) and the running system. GitHub has no one to log in.
  {
    id: 'e2e',
    title: 'end-to-end: real login, real services, real databases',
    localOnly: true,
    steps: [{ name: 'end-to-end tests', cwd: 'frontend', run: 'npm run test:e2e', kind: 'e2e' }],
  },
  // Needs YOUR AWS keys (backend/.env). At most 5 items, deleted at the end. Never part of test:all.
  {
    id: 'aws',
    title: 'real DynamoDB: insert, update and delete 3 items',
    localOnly: true,
    steps: [{ name: 'tests with the real table', cwd: 'backend', run: 'npm run test:aws', kind: 'aws' }],
  },
];
