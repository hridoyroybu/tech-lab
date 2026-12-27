# Testing

## All commands

Run these in the repo root (`tech-lab/`).

| I want to… | Command | Docker? |
|---|---|---|
| Check my change quickly (all unit tests) | `npm test` | no |
| Test the backend services with real databases | `npm run test:integration` | yes |
| Test every page in a browser, in the background | `npm run test:ui` | no |
| Test the online version (GitHub Pages) | `npm run test:online` | no |
| **Watch the browser test itself** | `npm run test:watch` | no |
| Test everything together with my real login | `npm run test:e2e` | yes, the running system |
| Test my real DynamoDB table (3 items, deleted again) | `npm run test:aws` | no |
| Run everything except end-to-end and AWS | `npm run test:all` | yes |
| See the names of all jobs | `npm run test:list` | no |

The first time, install the packages of each folder with `npm ci`, and the test browser with `npx playwright install chromium` in `frontend/`.

### One part only

| Part | Command |
|---|---|
| One service, everything | `node scripts/ci/ci.mjs backend` (or `dataflow-hub`, `scale-hub`, `inventory-hub`, `frontend`, `frontend-ui`, `frontend-online`) |
| One service, one kind | `node scripts/ci/ci.mjs scale-hub --only=integration` |
| Unit tests of a service | `npm test` in its folder |
| Types of the code and the tests | `npm run typecheck` in its folder |
| One frontend unit test file | `npx jest hashing` in `frontend/` |
| Frontend unit tests with coverage | `npm run test:coverage` in `frontend/`, then open `coverage/unit/lcov-report/index.html` |
| Browser tests of one page | `npm run test:ui -- scale-hub` in `frontend/` |
| Report of the last browser run | `npm run test:report` in `frontend/` |

One integration test file: start the test databases once with `npm run stack:up`, then run this in the service's folder, and `npm run stack:down` at the end:

```powershell
node -r ts-node/register/transpile-only --test --test-force-exit test/integration/payments.test.ts
```

## Watch the tests in the browser

These run in `frontend/`. A browser window opens and works by itself, one test after another. The dark bar at the bottom says which test is running, and an orange ring shows each click.

| Command | What you see |
|---|---|
| `npm run test:watch` | All browser tests, with a fake backend |
| `npm run test:watch -- scale-hub` | Only one page: `app`, `browser-labs`, `backend-labs`, `dataflow-hub`, `scale-hub`, `inventory-hub`, `architecture`, `labs` |
| `npm run test:online:watch` | The online version |
| `npm run test:e2e:watch` | The real system, with your login |
| `npm run test:studio` | Playwright's own window: choose tests, run them again, go back to any step |

Faster or slower (milliseconds between steps, normally 500):

```powershell
$env:PW_SLOWMO = '1000'; npm run test:watch -- scale-hub; Remove-Item Env:PW_SLOWMO
```

## The four kinds of tests

| Kind | What is real | What is fake | Where |
|---|---|---|---|
| **Unit** | One function, class or route | Everything around it | services: `test/unit/`, frontend: `*.spec.ts` next to the code |
| **Integration** | A service with PostgreSQL and Redis | Other services, AWS, the card company | services: `test/integration/` |
| **Browser** | The whole app in Chrome | The backend and the login | `frontend/e2e/ui/`, `frontend/e2e/online/` |
| **End-to-end** | Everything, with your login | Nothing | `frontend/e2e/real/` |

Write a test at the lowest kind that can prove the point. Use a browser test for what a user sees, and end-to-end only for the most important journeys.

**Your data is safe.** Integration tests use throwaway databases (`docker-compose.test.yml`, ports 55432 and 56379) that live in memory and are removed afterwards. Browser tests start their own copy of the app on ports 4300 and 4301 with template settings, and cannot reach the internet. Only end-to-end tests touch your running system:
- DataFlow Hub deletes the file it uploads.
- Inventory Hub deletes the order it creates; the stock history keeps its entries.
- Scale Hub leaves one new wallet with made-up money.

### AWS and your bill

Only `npm run test:aws` uses real AWS. It inserts 3 items into your DynamoDB table, updates them, and deletes them again, also when a test fails. It needs the AWS keys in `backend/.env`, and it never runs with another command or on GitHub. **Keep it at 5 items or fewer.**

Everywhere else S3, DynamoDB and Lambda are fakes, and real calls are blocked:
- Backend tests cannot reach the internet (`backend/test/support/no-internet.ts`).
- Browser tests cannot reach anything but their own copy of the app.
- End-to-end tests block the S3, DynamoDB, Lambda and GraphQL calls (`frontend/e2e/support/real.ts`). Only your login uses Cognito.

S3 and Lambda have no real test: the app cannot delete an uploaded file or a Lambda note, so each run would leave something behind.

### End-to-end: the login

The first run opens a normal Chrome window, where you log in yourself. The session is saved in `frontend/e2e/.auth/` (git-ignored) and used again next time. When it has expired: `npm run test:e2e:login` in `frontend/`. A service that is not running does not fail its tests: they are skipped, and the message says how to start it.

## How we write a test

```ts
import '../support/env';                          // 1. support first: it sets harmless settings
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { logicalShardFor } from '../../src/platform/shard-router';

describe('Sharding: where an account lives', () => {   // 2. the subject
  it('always gives the same shard for the same account', () => {   // 3. what it does, in plain words
    const id = 'account-1';                       // arrange

    const shard = logicalShardFor(id);            // act

    assert.equal(logicalShardFor(id), shard);     // assert
  });
});
```

- One behaviour per test, with a name you can read as a sentence.
- Test what comes out, not how the code does it.
- Repeated steps go into a small helper at the top of the file. Helpers for several files live in `test/support/` or `e2e/support/`.
- No waiting for a fixed time. Wait for the result, or use a fake clock.
- Services use Node's own test runner, the frontend uses Jest, and browser tests use Playwright. The pattern is the same everywhere; browser tests use `test` instead of `it`, and get the app as `app`:

```ts
import { expect, test } from '../support/test';

test.describe('Rate Limiting', () => {
  test('says so when a request is blocked', async ({ app, page }) => {
    await app.answer('POST /api/rate-limit/token-bucket/request', () => ({ status: 429, json: { message: 'Bucket is empty' } }));
    await app.open('/rate-limit');

    await page.getByRole('button', { name: 'Fire 1 request' }).click();

    await expect(page.getByText('Bucket is empty')).toBeVisible();
  });
});
```

A new lab in `features.data.ts` is opened by the browser tests automatically.

## GitHub

The steps are written once, in `scripts/ci/jobs.mjs`. Your machine and GitHub both use that file.

| Workflow | Pull request into `develop` / `main` | Merge into `develop` | Merge into `main` |
|---|---|---|---|
| `ci.yml`: frontend unit, browser and online tests | ✅ runs | ✅ runs | – |
| `deploy-pages.yml`: the same tests, then publish | – | – | ✅ runs |
| `backend-tests.yml`: unit and integration tests of the 4 services | ⏭ skipped | ⏭ skipped | ⏭ skipped |

Each one starts only when files of its part change. End-to-end tests never run on GitHub, because nobody can log in there.

**Switch the backend tests on** when you deploy the backend: Settings → Secrets and variables → Actions → **Variables** → add `RUN_BACKEND_TESTS` with the value `true`. No code change is needed. To run them only once: Actions → Backend tests → **Run workflow**.

When a browser test fails on GitHub, the run page has a report to download (for example `frontend-ui-report`).

## Not covered

- Real S3 and Lambda calls, real push messages and the real Google login page. The code around them is tested with fakes.
- How a page looks. The tests check content and behaviour, not colours or spacing.
- Turning real containers off. For that there are drills: `npm run drill` in `inventory-hub/`, and `scale-hub/scripts/drill.js`.
