// ONE list of CI jobs, used by both:
//   - GitHub Actions (ci.yml and frontend-tests.yml run `node scripts/ci/ci.mjs run <job>`)
//   - your machine (`node scripts/ci/ci.mjs`, or `npm run ci:local` in frontend/)
// so the two can never drift apart. Change a step here and both follow.
//
// Step fields:
//   name      shown in logs and in the summary
//   cwd       folder (relative to the repo root)
//   run       shell command
//   install   true → dependency install: always in CI, locally only with --install
//   ciOnly    true → skipped on your machine (e.g. would overwrite your real files)
//   localRun  a different command for your machine
//   tests     'node' | 'jest' | 'playwright' → its output is parsed for the summary
//   layer     test layer shown in the summary
//
// Job fields: services ('redis'), localOnly, optIn (needs a flag locally).

/** @typedef {{ name: string, cwd: string, run: string, install?: boolean, ciOnly?: boolean, localRun?: string, tests?: 'node'|'jest'|'playwright', layer?: string, env?: Record<string,string> }} Step */
/** @typedef {{ id: string, title: string, services?: 'redis'[], steps: Step[], localOnly?: boolean, optIn?: string }} Job */

const serviceJob = (svc) => ({
  id: svc,
  title: `${svc} — typecheck, unit tests, build`,
  steps: [
    { name: 'install', cwd: svc, run: 'npm ci', install: true },
    { name: 'typecheck', cwd: svc, run: 'npm run typecheck' },
    { name: 'unit tests', cwd: svc, run: 'npm test', tests: 'node', layer: 'Unit' },
    { name: 'build', cwd: svc, run: 'npm run build' },
  ],
});

/** @type {Job[]} */
export const JOBS = [
  serviceJob('backend'),
  serviceJob('dataflow-hub'),
  serviceJob('scale-hub'),

  {
    id: 'backend-redis',
    title: 'backend — tests with a real Redis',
    services: ['redis'],
    steps: [
      { name: 'install', cwd: 'backend', run: 'npm ci', install: true },
      { name: 'tests incl. Redis rate limiter', cwd: 'backend', run: 'npm test', tests: 'node', layer: 'Integration' },
    ],
  },

  {
    // Its tests need three databases and a cache: the same containers as the app,
    // but databases of their own ("inventory_test"). They keep running afterwards;
    // stop them with: docker compose --profile inventory stop
    id: 'inventory-hub',
    title: 'inventory-hub — typecheck, unit, integration, API functional, build',
    steps: [
      { name: 'install', cwd: 'inventory-hub', run: 'npm ci', install: true },
      { name: 'typecheck', cwd: 'inventory-hub', run: 'npm run typecheck' },
      { name: 'unit', cwd: 'inventory-hub', run: 'npm run test:unit', tests: 'node', layer: 'Unit' },
      { name: 'env files referenced by env_file', cwd: '.', ciOnly: true, run: 'touch backend/.env dataflow-hub/.env' },
      { name: 'databases and cache', cwd: '.', run: 'docker compose --profile inventory up -d --wait inventory-catalog inventory-shard-0 inventory-shard-1 inventory-cache' },
      { name: 'integration (real databases)', cwd: 'inventory-hub', run: 'npm run test:integration', tests: 'node', layer: 'Integration' },
      { name: 'API functional (HTTP + real databases)', cwd: 'inventory-hub', run: 'npm run test:functional', tests: 'node', layer: 'Functional (API)' },
      { name: 'build', cwd: 'inventory-hub', run: 'npm run build' },
    ],
  },

  {
    id: 'frontend',
    title: 'frontend — unit tests (Jest) + production build',
    steps: [
      // The real environment files are git-ignored; CI builds against the template.
      // Never locally: it would overwrite your real environment files.
      { name: 'environment files from template', cwd: 'frontend/src/environments', ciOnly: true,
        run: 'cp env.example.ts environment.ts && cp env.example.ts environment.prod.ts' },
      { name: 'install', cwd: 'frontend', run: 'npm ci', install: true },
      { name: 'typecheck test code', cwd: 'frontend', run: 'npm run typecheck:tests' },
      { name: 'unit (Jest)', cwd: 'frontend', run: 'npx jest --ci', tests: 'jest', layer: 'Unit (UI)' },
      { name: 'production build', cwd: 'frontend', run: 'npx ng build --configuration production --output-path dist-ci' },
    ],
  },

  {
    id: 'inventory-ui',
    title: 'Inventory Hub — UI functional (Playwright, fake backend)',
    steps: [
      { name: 'environment files from template', cwd: 'frontend/src/environments', ciOnly: true,
        run: 'cp env.example.ts environment.ts && cp env.example.ts environment.prod.ts' },
      { name: 'install', cwd: 'frontend', run: 'npm ci', install: true },
      { name: 'browser', cwd: 'frontend', run: 'npx playwright install --with-deps chromium',
        localRun: 'npx playwright install chromium' },
      { name: 'UI functional', cwd: 'frontend', run: 'npm run test:ui', tests: 'playwright', layer: 'Functional (UI)' },
    ],
  },

  {
    id: 'compose',
    title: 'docker compose files are valid',
    steps: [
      { name: 'env files referenced by env_file', cwd: '.', ciOnly: true, run: 'touch backend/.env dataflow-hub/.env' },
      { name: 'dev compose', cwd: '.', run: 'docker compose -f docker-compose.yml config -q' },
      { name: 'dev compose, all profiles', cwd: '.', run: 'docker compose -f docker-compose.yml --profile scale --profile inventory --profile files --profile loadtest config -q' },
      { name: 'prod compose', cwd: '.', run: 'docker compose -f docker-compose.prod.yml config -q' },
    ],
  },

  // Local only: needs YOUR login (Google / Cognito). GitHub has no one to log in.
  {
    id: 'inventory-e2e',
    title: 'Inventory Hub — end-to-end (Playwright, real login)',
    localOnly: true,
    optIn: '--e2e',
    steps: [
      { name: 'start the system', cwd: '.', run: 'docker compose --profile inventory up -d --wait inventory-hub inventory-worker inventory-lb backend' },
      { name: 'end-to-end journeys', cwd: 'frontend', run: 'npm run e2e', tests: 'playwright', layer: 'End-to-end' },
    ],
  },
];

/** The scale-hub Docker drill stays a plain workflow job (≈10 min, ~1 GB of images). */
export const CI_ONLY_JOBS_NOT_HERE = ['scale-hub-drill'];
