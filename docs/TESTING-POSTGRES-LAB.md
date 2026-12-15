# Testing — PostgreSQL Lab

Automated tests for the PostgreSQL Fulfillment Lab (`/postgres-lab`), in four layers.
Everything except E2E runs on GitHub for every pull request into `main`. All of it,
E2E included, runs on your machine with one command.

## At a glance

| Layer | What it proves | Tool | Runs against | Tests | Where |
|---|---|---|---|---:|---|
| **Unit (backend)** | Input checks (codes, numbers, prices, email, dates, order lines) and how errors become HTTP codes | `node:test` | code only | 26 | CI + local |
| **Unit (frontend)** | API service sends the right requests; page and dashboard logic (forms, filters, buttons per status, busy and error states, chart scales) | Jest + jest-preset-angular | code only, fake API | 38 | CI + local |
| **Integration** | Real SQL behaviour: sample data, create/edit/delete rules, stock moves, allocate → ship / release / cancel, savepoint rollback on backorder, dashboard numbers, **concurrency** (no overselling, no deadlocks, capacity under parallel writes) | `node:test` + `pg` | real PostgreSQL (test database) | 57 | CI + local |
| **Functional — API** | All 22 endpoints over HTTP: status codes, messages, response shape, 401 without a token, 500 (not a hang) on unexpected DB errors | `node:test` + supertest | Express + real PostgreSQL | 20 | CI + local |
| **Functional — UI** | The page in a real browser: what is shown, what is sent, error and empty states, confirm dialogs, disabled buttons while busy, login redirect | Playwright | Angular dev server, **mocked API** | 19 | CI + local |
| **End-to-end** | Real journeys: browser → Angular → backend → PostgreSQL, with your real login | Playwright | full stack, test database | 7 journeys (+ login step) | **local only** |

**Total: 160 automated tests + 7 E2E journeys.**

## Commands

From the repo root:

| Command | Runs |
|---|---|
| `npm run ci:local` (or `make ci-local`) | Every job GitHub CI runs, with a summary table at the end |
| `npm run ci:local:e2e` | … plus the E2E journeys with your login |
| `npm run test:pglab` (or `make test-pglab`) | PostgreSQL Lab only: unit, integration, API + UI functional |
| `npm run e2e:pglab` (or `make e2e-pglab`) | PostgreSQL Lab E2E only |
| `npm run ci:list` | List the jobs |
| `node scripts/ci/ci.mjs pglab-backend` | One job (any id from the list) |
| `npm run ci:local -- --install` | Also run `npm ci` first, as CI does |
| `npm run ci:act` | The real workflow file in Docker with [act](https://github.com/nektos/act) (`winget install nektos.act`); use it when you change `ci.yml` |

Single layers, from a service folder:

| Folder | Command |
|---|---|
| `backend/` | `npm run test:pglab:unit` · `npm run test:pglab:integration` · `npm run test:pglab:functional` · `npm run typecheck` |
| `frontend/` | `npm test` (Jest) · `npm run test:ui` (add `-- --ui` for Playwright's debug UI) · `npm run e2e` · `npm run e2e:login` · `npm run e2e:report` |

`ci:local` starts a **throwaway** PostgreSQL (port 55432) and Redis (port 56379) in
Docker and removes them at the end. Your dev containers and data are not touched.
Docker Desktop must be running.

## CI on GitHub

`.github/workflows/ci.yml` runs on **pull requests into `main`** and after a merge to `main`.
Every job calls `node scripts/ci/ci.mjs run <job>`. The steps come from
**`scripts/ci/jobs.mjs`**, the same file the local run uses, so CI and your machine can't drift apart.
Each run page shows a **test summary table** (passed / failed / skipped per layer).
If the UI tests fail, their Playwright report is attached to the run (it only holds a fake token).

| Job | Layers |
|---|---|
| `backend`, `dataflow-hub`, `scale-hub` | typecheck, unit tests, build |
| `backend-redis` | backend tests with a real Redis |
| `pglab-backend` | PostgreSQL Lab unit + integration + API functional (PostgreSQL service container) |
| `frontend` | Jest unit tests + production build |
| `pglab-ui` | PostgreSQL Lab UI functional (Playwright, mocked API) |
| `compose` | compose files are valid |
| `scale-hub-drill` | Docker drill + short load test (CI only) |

## End-to-end with your real login

Login is **not** bypassed or simplified for tests. E2E uses a real Cognito session:

1. `npm run ci:local:e2e` (or `cd frontend && npm run e2e`).
2. The first time, or when the saved login has expired, **a normal Chrome window opens on
   the login page. You sign in yourself** ("Login with Google"). Google refuses sign-in in a
   browser that Playwright controls, so this window is plain Chrome with its own profile
   (`frontend/e2e/.auth/chrome-profile`). While you sign in, the test only reads the tab's
   address from Chrome's local debug list. It connects only once you are back on
   `localhost:4200`, copies the app's tokens, and closes the window. It never sees or types
   your password, and it waits up to 5 minutes.
3. The session is saved to `frontend/e2e/.auth/user.json` (**git-ignored**, contains tokens)
   and reused. The app refreshes tokens on its own, so you log in again only when the
   refresh token expires (Cognito default: 30 days).

What the E2E run starts:

- **Backend on :3000** via `npm run e2e:server`. Cognito settings come from `backend/.env`
  as usual. Only the lab database is swapped to the **test database**.
  **Port 3000 must be free.** If the dev Docker backend is running, stop it first:
  `docker compose stop backend` (and `docker compose start backend` afterwards).
  The run refuses to reuse an existing backend, because that one uses your dev data.
- **Angular on :4200** (an already running `ng serve` is reused).

The login step needs Google Chrome installed (or set `CHROME_PATH`). The E2E run also starts
a throwaway Redis (port 56379) so the test backend runs like the real one.

## Safety

- **Your dev data is never touched.** Tests use a separate database (`techlab_test`;
  `ci:local` uses a throwaway container). The test helpers and `e2e:server` **refuse** any
  database whose name does not contain `test`, because they reset and clear all lab data.
- **No secrets in tests.** Unit and API tests use placeholder Cognito settings, and UI tests use
  a fake token with a mocked API. Only E2E uses your real session, and it stays on your
  machine: `e2e/.auth/`, `test-results/` and `playwright-report/` are git-ignored and excluded
  from Docker builds. Traces (which record request headers) are kept only for failing tests.

## Bugs the tests found (fixed)

1. **Impossible dates could hang or crash the backend.** `2026-02-30` passed validation
   (`Date.parse` rolls it over to March 2), and PostgreSQL then rejected it. Because Express 4
   does not catch rejected promises, the request hung, and on Node 22 an unhandled rejection can
   stop the process. Fixed in two places: dates are now checked to be real calendar days, and
   every lab route sends unexpected errors to the 500 handler instead of re-throwing.
   (`/summary` and `/dashboard` had the same problem whenever the database failed.)
2. **Misleading stock message.** Removing more units than are on hand said
   *"0 unit(s) … are reserved by orders"*. It now says *"Only 1 unit(s) of SKU-LAP-14 at WH-SYL;
   cannot remove 5."*
3. **Accessibility.** The product and quantity inputs on order lines had no label for screen
   readers. They now have one ("Product, line 1", "Quantity, line 1").

## Where things are

```
backend/
  src/lib/postgres-lab-validation.ts   input checks (moved out of postgres-lab-admin.ts so they can be unit tested)
  src/lib/postgres-lab-errors.ts       LabError + error → HTTP mapping
  scripts/e2e-server.ts                backend for E2E, on the test database
  test/postgres-lab/
    unit/          validation, error mapping
    integration/   sample data, admin CRUD + stock, order lifecycle, concurrency, dashboard
    functional/    HTTP API
    support/       test env (test DB + safety check), DB helpers, Express app
frontend/
  jest.config.js, setup-jest.ts, tsconfig.spec.json
  src/features/postgres-lab/*.spec.ts      Jest unit tests
  src/features/postgres-lab/testing/       shared fake data (Jest + Playwright)
  playwright.ui.config.ts                  UI functional (mocked API)
  playwright.e2e.config.ts                 E2E (real login + backend)
  e2e/ui/                                  UI functional tests + mock API
  e2e/real/                                login step + E2E journeys
scripts/ci/
  jobs.mjs                                 the CI jobs (single source)
  ci.mjs                                   runs them on GitHub and locally, prints the summary
```

`backend/scripts/postgres-lab-dashboard-check.js` (a manual script that printed dashboard
numbers) is replaced by `test/postgres-lab/integration/dashboard.test.ts`, which asserts them.

## Troubleshooting

| Problem | Fix |
|---|---|
| Integration tests are **skipped** locally | PostgreSQL isn't reachable on 127.0.0.1:5432. Run `docker compose up -d postgres`, or use `npm run ci:local` (throwaway DB). In CI a missing DB fails instead of skipping. |
| E2E: `Port 3000 is in use` | `docker compose stop backend` |
| E2E: Google says "This browser or app may not be secure" | Sign in only in the window the login step opens (plain Chrome). If it persists, delete `frontend/e2e/.auth/` and run again. |
| E2E: login expired | Run again and log in in the window, or run `cd frontend && npm run e2e:login`. |
| `frontend` job fails locally at "production build" with `firebaseConfig` / `VAPID_KEY` | Your local `src/environments/environment.prod.ts` is missing those exports (CI builds from `env.example.ts`). Add them as in `environment.ts`. |
| See why a UI/E2E test failed | `cd frontend && npx playwright show-report playwright-report/ui` (or `npm run e2e:report`) |
