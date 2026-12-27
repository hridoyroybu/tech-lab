# Progress log (read this first when resuming)

User-facing summary of all uncommitted work: `docs/REVIEW-NOTES.md`. Open hazard C12: dev and prod compose share the same volumes (same project name) — never run both at once.

Newest entry on top. Each entry: what was done, what was verified, what is next. Keep it short; details live in the other references and in the code.

## 2026-12-26 — one test setup for the whole repo (done, uncommitted)

- One pattern (describe / it in plain words, arrange-act-assert, helpers in `support/`) and one layout: `test/unit`, `test/integration`, `test/support` per service; `frontend/e2e/{ui,online,real,support}`. Guide: `docs/TESTING.md`.
- `scripts/ci/jobs.mjs` holds every step; `--only=<kind>` picks a kind. Integration tests use `docker-compose.test.yml` (in memory, ports 55432 / 56379) via `test-support/stack.ts`.
- Browser tests run their own app copy with template settings (`ui-test` :4300, `online-test` :4301 in `angular.json`), never the user's `environment.ts` or :4200.
- Watch mode: `--headed` sets PW_WATCH → slow motion, caption, click ring (`e2e/support/watch.ts`).
- Bugs the new tests found, fixed: metrics middleware lost the route prefix; optimistic lock lab wrote balance and version into each other; indexing lab's EXPLAIN did not measure a full scan; dataflow-hub could set a finished job back to "queued".
- Not run: the end-to-end journeys (need the user's login).

## 2026-12-20 — one switch for local vs online + GitHub Pages deploy (done, uncommitted)

- Switch: `hasBackend` in `frontend/src/environments/environment*.ts` (missing = true). Only `frontend/src/core/config/app-mode.ts` reads it: `HAS_BACKEND`, `AUTH_VIA_BACKEND`, `isPageAvailable()`, `availableGroups()/availableFeatures()`.
- Labels: `features.data.ts` is the only list (sidebar derives its labels from it). jwt fixed to simulated → 19 simulated / 23 real.
- Online (false): sidebar toggle locked to Simulated, home + ⌘K search filtered, `withBackendGuard()` in `app.routes.ts` sends real labs to `/local-only`, no push sync, login goes straight to Cognito `/oauth2/token` (needs a public app client with no secret). Interceptor never sends our token to `/oauth2/token`.
- Firebase worker registered relative to the base href with Firebase's own scope (works under `/tech-lab/`, doesn't replace sw-push.js on `/`).
- Deploy: `.github/workflows/deploy-pages.yml` → `scripts/write-pages-env.mjs` writes git-ignored `environment.pages.ts`, `ng build --configuration pages --base-href /<repo>/`, 404.html copy. Setup in `docs/DEPLOY.md`.
- Verified: jest 277, both type checks, UI suite 42 (+4 online-mode tests with `PW_APP_MODE=pages` against `ng serve --configuration pages`), pages build has `<base href="/tech-lab/">`. Not verified: real Cognito/Firebase online (needs the user's console setup).

## 2026-12-18 — dataflow-hub fix pass (done, uncommitted)

- CSV: rows with too few/too many values → invalid rows with the reason (`relax_column_count` + `on_record`), not a failed job; outputs written with the file's real header (before, the invalid file took its columns from the first bad row); separator detected from the header (`,` `;` tab `|`); dedup without `uniqueBy` → `email` column if present, else the whole row; a repeated header name fails clearly (`BadHeaderError`, not retried).
- API: non-UUID job id → 404 (was 500); job list returns row counts and error message; non-English upload names repaired (`lib/file-name.ts`, multer reads them as Latin-1); `/health` has a `worker` check (BullMQ `getWorkers`) plus queue counts.
- Frontend: plain intro box (`dataflow-hub`), worker hint, real totals, live refresh while jobs move, Jobs page paging + rows column, duplicate Upload tab/component removed (no redirect).
- Verified: dataflow-hub 21 unit tests, smoke 27/27 (6 new checks), frontend jest 260, UI suite 41 (5 new in `dataflow-hub.ui.spec.ts`).
- The worker container was stopped (since 2026-12-17) and is left stopped as found. Start: `docker compose start dataflow-hub-worker`.

## 2026-12-17 — Architecture section: Low Level Design, Design Principles, Design Patterns (done, uncommitted)

- New page `/low-level-design` (`?view=`): method, reading diagrams, 7 worked examples, practice. `/solid` is now "Design Principles" (SOLID + KISS, YAGNI, DRY, `?p=`) with a change-request simulator and a quiz. `/design-patterns` (`?p=`) starts with the problem; each of the 12 patterns has a live demo.
- Content is plain data (`features/*/content/*.ts`); diagrams are drawn from data by `shared/components/diagrams`. Frames in sequence diagrams count from 1.
- The pages show the code their demos run: after changing `features/*/examples/*.ts`, run `npm run examples`.
- Tests check diagram layout, code syntax, highlighted lines, and that every "in this project" quote still exists in the real file. If such a test fails after a refactoring, update the quote on the page.
- UI tests: `e2e/ui/architecture.ui.spec.ts`.
- Known: the app sidebar has no phone layout (always about 230 px), so all pages are squeezed below about 760 px.

## 2026-12-15 — inventory-hub replaces the PostgreSQL lab (done, uncommitted)

Guide: `docs/INVENTORY-HUB.md`. Page `/inventory-hub` (tabs Dashboard, Orders, Shipments, Admin, Monitoring, How it works); `/postgres-lab` redirects there.
- Tests: 31 unit, 25 integration, 29 API, 5 gateway, 6 Jest, 20 browser (fake backend), failure drill 7/7. The 4 real-login journeys are written but not run yet (saved login expired).
- The old lab is disconnected (route, CI, scripts). Its files and its tables (`postgres_lab` schema, `techlab_test` database) are waiting for the owner to delete them. Never drop `indexing_lab`: the indexing page uses it (`backend/src/lib/indexing-lab-pool.ts`).

Gotchas: a read copy needs `max_connections` ≥ its primary; a copy that was off too long must be cloned again (remove only its own volume); decorators need a class to be defined above its use; the gateway strips `/inventory`, so the service's routes are at the root. Lock a storage with FOR NO KEY UPDATE, never FOR UPDATE: inserting a reservation needs a key-share lock on it (foreign key), and the full lock deadlocks deliveries against allocations (fixed 2026-12-17, `test/integration/same-moment.test.ts`).

## 2026-12-11 — labs ✅ (uncommitted)

All verified by `make scale-drill` (16 sections, ALL PASSED) + 28 scale-hub unit tests.
- **Live shard move**: `POST /admin/shards/:n/move {to_node}` → reconciler leader runs it (`domains/sharding/shard-move.ts`): copy (target INCOMING) → freeze source (SH002 → 503 SHARD_MOVING) → wait older txns → catch-up copy → verify fingerprints → switch map + NOTIFY → drop old rows. Triggers now guard every write (`migrations/shard/003`); scatter reads use `live_*` views. Under 3 concurrent payers: frozen ~80–290 ms, every payment credited once.
- **Read replica** `pg-shard-0-replica` (pg_basebackup -R, custom hba via `scale-hub/postgres/`). Writes return `X-Commit-LSN`; `GET /accounts/:id?consistency=strong|eventual|ryw&min_lsn=`. Lag knob `POST /admin/replicas/0/delay`. Gotcha: standby needs max_connections ≥ primary; header values must be ASCII.
- **Cache** `scale-cache` (Redis 32 MB LRU, no persistence). `GET /accounts/:id/summary` cache-aside, delete-after-commit (API + event consumer). Stampede ×60: none=60, singleflight=2, lock=1 DB loads.
- **Network faults** toxiproxy in front of shard primaries + PSP (catalog + replication direct). Readiness = catalog + map only (degradedNodes reported). Connection errors → 503 NODE_UNAVAILABLE; pg `query_timeout` 5 s; broken clients destroyed in withTx.
- **Files** (profile `files`): SeaweedFS S3 API (MinIO images are no longer published) + nginx CDN on :8090. Multipart, presigned part URLs, resume via ListParts, share tokens hashed in catalog, max-age ≤ remaining TTL (cap 60 s).
- Frontend: `/scale-hub/labs` page for all five. Not clicked through (needs Cognito login).
- Found + fixed: local dev images `tech-lab-backend`/`tech-lab-dataflow-hub*` had been overwritten by prod builds (old shared project name) → rebuilt.

## 2026-12-11 — cleanups ✅ (uncommitted)

- Prod compose has `name: tech-lab-prod` → own volumes/images (fixes C12: dev+prod shared Postgres data). Prod data starts empty.
- dataflow-hub production image runs as `node` (C10). Verified: prod stack healthy, app containers `id -un` = node, smoke 21/21; test volumes removed afterwards (`down -v` on tech-lab-prod only).
- CSP added to `frontend/nginx/nginx.conf` (C11) — origins from a grep of the SPA (AWS, Cognito, googleapis, gstatic for the FCM worker, placehold.co). Verified home page in a temp nginx: no CSP violations. Not verified: logged-in pages (Firebase push, AWS demos).
- Backend: `src/lib/logger.ts` JSON logger, all `console.*` replaced; axios request/response logging is now `debug` (LOG_LEVEL=debug to see it). **Security fix:** push.routes no longer prints a generated VAPID private key.
- CI: `backend-redis` job (Redis service, rate-limit test runs) and `scale-hub-drill` job (compose scale stack, drill, 20 s k6). Not run on GitHub yet.
- Note: the owner started the scale stack themselves at 10:40 — don't stop containers you didn't start.

## 2026-12-11 — scale-hub slices 4 + 5 ✅ frontend pages, k6, overload protection (uncommitted)

- **Slice 4 (frontend)**: `frontend/src/features/scale-hub/` lazy, auth-guarded route `/scale-hub` (sidebar "Scale Hub", feature card in features.data.ts). Tabs: Control center (live topology + invariants + pipeline), Payments sandbox (wallets, pay / same-key retry, PSP mode switch, crash-after-PSP, timeline, ledger, invariants), Shards (64-cell map), Event pipeline, Load & overload. All calls → gateway `/scale/*` (`ScaleApiService`), polling paused in hidden tabs (`shared/poller.ts`). Dev build compiles. **Not clicked through**: needs the owner's Cognito login.
- **Slice 5 (backend)**: `platform/overload.ts` — per-replica in-flight limiter (MAX_INFLIGHT 64, reads shed at 75 %) → 503 + Retry-After + X-Shed; 10 s latency window (p50/p95/p99). `platform/psp-guard.ts` — PSP bulkhead (16 calls/replica) + circuit breaker (5 unknowns → open 5 s → one half-open trial). Only NEW payments are gated (checked inside the create tx before insert; replays never gated); refused → 503 CIRCUIT_OPEN / PSP_BUSY, nothing recorded, client retries with the same key. `GET /admin/load` = replica stats + HAProxy CSV (`LB_STATS_URL`).
- **k6**: compose service `k6` (grafana/k6:0.54.0, 107 MB, profile `loadtest`, run on demand), script `scale-hub/loadtest/payments.js` (RATE, DURATION, PROFILE=steady|ramp, WRITE_SHARE, PSP_MODE, PSP_DELAY_MS). 503s counted as expected; threshold = unexpected_errors < 1 % and read p95 < 500 ms. mock-psp limit raised to 128M.
- **Measured on the laptop**: 100 req/s → p95 10 ms, 0 errors; ramp to 1500 → ~970 req/s avg, p95 18 ms, 0 errors (laptop didn't saturate; 1 shed); slow PSP 1.5 s at 300 req/s → bulkhead refused ~2000, reads p50 1.2 ms; PSP timing out at 60 req/s → breaker 503s, reads p95 1.9 ms; afterwards reconciler settled all UNKNOWN, invariants ok, PSP == credited (18,308 payments total). Drill still ALL PASSED. Tests: scale-hub 25, backend 6 (+1 Redis skip).
- Gotcha: mock-psp `slow` default delay is 3000 ms (> 2000 ms PSP timeout) → behaves like a timeout. Use PSP_DELAY_MS=1500 for a real bulkhead test.
- Disk after load tests: shard volumes ~300 MB, Redpanda 21 MB.

## 2026-12-11 — scale-hub slice 3 ✅ gateway route + HAProxy + 2 replicas (uncommitted)

- Gateway (backend): `routes/signed-proxy.ts` = generic signing stream proxy; `/prod` and new `/scale` both use it. `/scale` → `SCALE_HUB_URL` (compose: http://scale-lb:3200), own secret `SCALE_HMAC_SECRET` (dev default `dev-scale-hmac-secret`; unset in prod → 503), forwards `x-chaos`, rate limit 300/60s in its own bucket (`prodRateLimit(..., { name: 'scale' })`). CORS exposes `X-Served-By`. Test: `backend/test/signed-proxy.test.ts`.
- scale-hub: `src/lib/gateway-signature.ts` (3rd copy — keep in sync; test compares with backend copy), `src/platform/gateway-auth.ts` (verify v2 + one-time request id in catalog `gateway_nonces`, fail closed). Signed requests: owner = gateway user, other users' accounts → 404, new `GET /accounts` (scatter-gather by owner). Unsigned allowed only while `REQUIRE_GATEWAY=false` (dev, for drills/k6).
- Drain: SIGTERM → readiness 503 + `Connection: close` for `DRAIN_DELAY_MS` (3 s) → server.close. keepAliveTimeout 65 s (> HAProxy idle).
- Compose: `scale-hub` has `replicas: 2` (256M each, no host port); `scale-lb` = haproxy:2.9-alpine on 127.0.0.1:3200 (+ stats :8404), config `scale-hub/haproxy/haproxy.cfg` (server-template over Docker DNS, leastconn, health /health/ready inter 1s fall 2, `retry-on conn-failure empty-response`, `X-Served-By`). Drill/steady-load default URL http://scale-lb:3200 (env in scale-events).
- Verified: backend 6 tests (+1 Redis skip), scale-hub 20 tests; drill all pass incl. crash → LB retries on other replica → client gets the replay (no error at all), 6 gateway checks; rolling restart under 20 rps (`scripts/steady-load.js`): 890/890 OK.
- Not verified end-to-end: browser → gateway → /scale needs a real Cognito login (unit-tested instead).

## 2026-12-11 — scale-hub slice 2 ✅ event pipeline, verified in Docker (uncommitted)

- **Redpanda** (`redpandadata/redpanda:v24.2.7`, image 619 MB) in the `scale` profile: 1 core, `--memory=320M`, limit 512M, internal network only, volume `scale_redpanda_data`. Topics created by the app: `payments.events` (3 partitions, key = account_id) and `payments.events.dlq` (1); retention 1 day / 32 MB per partition, 8 MB segments.
- **New roles** (same image): `relay`, `consumer`, and `events` = both in one process. Compose service `scale-events` runs `events` (256M).
  - Relay (`src/roles/relay.ts`): per node, one tx: `SELECT … FOR UPDATE SKIP LOCKED` → send (acks=all, idempotent producer) → mark published. At-least-once. Leader lock 72_420_002; exits if its lock connection drops. Prunes published rows after 24 h.
  - Consumer (`src/roles/consumer.ts`): group `scale-hub.payment-stats`; inbox row + `payment_stats` upsert in one tx (exactly-once effect); poison (bad JSON/fields) → DLQ topic + `dead_letters` table, partition moves on; transient errors retried, then thrown (offset not committed).
  - Wire format + validation: `src/domains/events/envelope.ts`. Catalog migration `002_events.sql` (inbox, payment_stats, consumer_counters, dead_letters).
- API: `GET /admin/pipeline` (outbox backlog per node, projection, consumer counters, last dead letters). The API never talks to Redpanda.
- Invariants: PSP comparison now uses `creditedSincePspStart` (mock PSP is in-memory), fixing the false mismatch after a PSP restart.
- Verified: typecheck; 16 unit tests; drill **32/32** (run from `scale-events` now; from the reconciler it skips the 5 event checks); Redpanda stopped → payment still SUCCEEDED, outbox backlog 2 → restarted → drained in ~2 s; whole scale stack ~335 MB RAM; scale-events and Redpanda stop in < 1 s, exit 0.
- Drill leaves synthetic `XTS`-currency PROCESSING rows in `payment_stats` (by design, never in SUCCEEDED totals).

## 2026-12-11 — scale-hub slice 1 ✅ done and verified in Docker (uncommitted)

**Goal of slice 1:** a runnable, laptop-sized core of Phase 3 + the payments half of Phase 4, without Redpanda/HAProxy yet.

Scope (see ADR-008 for the reductions vs the HLD):
- `scale-hub/` service (TS/Node, Express, `pg`; no other runtime deps). One image, role chosen by argv: `api` | `reconciler`.
- 2 Postgres shard containers (`pg-shard-0`, `pg-shard-1`); the small `catalog` database lives inside `pg-shard-0` (separate database) to save RAM.
- 64 logical shards → `shard_map` in catalog (0–31 → node 0, 32–63 → node 1). Router hashes `account_id` (sha256 → first 8 bytes → mod 64; Node built-in, no xxhash dep). Each shard has `owned_shards` + trigger that rejects rows for logical shards it doesn't own (`WRONG_SHARD`).
- Domain on each shard: `accounts`, `payments` (state machine), `payment_events`, `ledger_entries` (double entry, monthly range partitions), `outbox` (rows written, relay comes in slice 2). Client idempotency lives on `payments` (`UNIQUE(account_id, client_key)` + `request_hash`), not a separate `idempotency_keys` table.
- `mock-psp/` tiny service with runtime fault modes (ok, decline, slow, timeout-after-charge, error-before-charge, flaky), its own idempotency by key, status lookup.
- `reconciler` role: resolves payments stuck in `PROCESSING`/`UNKNOWN` by asking the PSP by idempotency key; ledger invariant check (ΣD = ΣC per txn and per shard).
- Compose: all new services under `profiles: ["scale"]` in `docker-compose.yml`, memory-capped, 127.0.0.1 ports; `restart: on-failure:5` only on scale-hub + reconciler (crash drill), never auto-start.

Status:
- ✅ Code written: `scale-hub/src` (config, logger, uuidv7, db pools, shard router, migrate, payments service + state machine + PSP client, accounts, invariants, api + reconciler roles), `scale-hub/migrations/{catalog,shard}`, `mock-psp/server.js` (zero deps).
- ✅ `tsc --noEmit` clean; `npm test` in scale-hub: 12 unit tests (hash spread, uuidv7, state machine, PSP client vs real mock-psp incl. every fault mode).
- ✅ Compose: `scale` profile in `docker-compose.yml` (pg-shard-0/1 on 127.0.0.1:5440/5441, mock-psp :3300, scale-hub :3200, scale-reconciler). Start only scale: `docker compose --profile scale up -d --build scale-hub scale-reconciler` (deps come along). `SCALE_PG_PASSWORD` in `.env.example`.
- ✅ Docker: `make scale-up` → all healthy, ~225 MB total. `make scale-drill` = **27/27 pass**: shard spread, idempotent replay, key reuse 422, 10 concurrent submits → 1 PSP charge, decline, PSP timeout-after-charge → UNKNOWN → reconciler → SUCCEEDED, PSP 503 → reconciler resends same key (attempt 2), **API process killed right after PSP charged → Docker restarts it → client retry gets same payment → reconciler credits once**, WRONG_SHARD (SH001) on the wrong node, scatter-gather, invariants, PSP charged == credited.
- ✅ All services stop in < 1 s (exit 0). CI matrix includes scale-hub; `make test` runs it.

Gotchas learned:
- Dev scale-hub/reconciler run ts-node-dev **without `--respawn`**: with it, a crashed child leaves ts-node-dev idling and Docker never restarts the container.
- Run the drill from the **reconciler** container (`DRILL_API_URL=http://scale-hub:3200`): an `exec` session inside the API container dies with the crash step.
- Drill data stays in the `scale_shard0_data`/`scale_shard1_data` volumes (small); To reset only scale-hub data: stop it, then `docker volume rm tech-lab_scale_shard0_data tech-lab_scale_shard1_data` (never `down -v`: it deletes every project volume, including dataflow-hub data). mock-psp state is in memory, so after restarting it `pspMatchesCredited` compares against a fresh PSP (expected mismatch).

Key behaviours to keep (don't regress):
- Payment row is written as PROCESSING with a fixed `psp_key` BEFORE calling the PSP; PSP call happens outside any DB transaction.
- Timeout/5xx/unreachable ⇒ UNKNOWN, never FAILED; only the reconciler resolves UNKNOWN (lookup by key; resend with the SAME key only if PSP has no record).
- `transition()` = `SELECT … FOR UPDATE` + allowed-source check; only the winner posts ledger (D psp_clearing / C acct:<id>) and bumps balance → exactly-once credit.
- Client `Idempotency-Key` is per account (`UNIQUE(account_id, client_key)`) + `request_hash` (reuse with a different body ⇒ 422).
- Chaos only when `CHAOS_ENABLED=true`: header `X-Chaos: crash-after-psp`; `PUT /admin/psp/mode`.

## 2026-12-11 — fix pass + Docker verification (done, uncommitted)

All must-fix audit items fixed and verified in Docker; see "Resolved" in `audit-findings.md`. Open: C1 (owner's `environment.prod.ts`), C10 (dataflow-hub runs as root), C11 (CSP).

## Next slices (planned) — pick up here

Not done yet (by design, ADR-008): HAProxy + replicas, gateway `/scale/*` route + HMAC guard (scale-hub currently trusts its caller and is only reachable on 127.0.0.1), PSP webhooks, auth/capture split, frontend pages, prod (compiled) image run, resharding.

- ~~Slice 2~~ done (see top).
- ~~Slice 3~~ done (see top).
- ~~Slice 4~~ done.
- ~~Slice 5~~ done. Optional next: cache lab, read replicas / read-your-writes, resharding (move a logical shard between nodes), CSP, compiled (prod) images for scale-hub.

## 2026-12-11 — PostgreSQL lab: user-entered data (done, uncommitted)

`/postgres-lab` now has tabs: **Admin** (storages, products, stock moves, customers), **Orders** (create/edit orders, allocate / ship / release / cancel / delete), **How it works**. Header buttons: Load sample data, Clear all data.
- Backend: `backend/src/lib/postgres-lab.ts` (schema, sample data, summary, allocation) + `postgres-lab-admin.ts` (all writes). Routes in `postgres-lab.routes.ts`; LabError → 4xx, pg 23505/23503 → 409, 23514 → 400.
- Schema additions (idempotent ALTERs): `warehouses.pick_priority` (replaces the hardcoded WH-DHK/CTG order), `orders.note/created_at`, status `cancelled`, `stock_reservations.status` held|shipped, `stock_movements` ledger (no FKs), `order_seq`/`customer_seq`, `lab_meta` (samples load only on first run, so "Clear all" survives restarts).
- Allocation is now all-or-nothing (SAVEPOINT; the old code left partial reservations on backorder and re-reserved them on retry) and locks inventory rows in (sku, warehouse) order to avoid deadlocks.
- Verified: 26 checks against real Postgres (capacity, reserved stock, ship, release, edit, FK deletes, two orders racing for the last units, consistency checks); user's data backed up and restored. UI not clicked through (needs Cognito login).
- 2026-12-11 later: **Dashboard tab** (default tab). `GET /api/postgres-lab/dashboard` in `backend/src/lib/postgres-lab-dashboard.ts`: 7 SQL queries (pipeline, fill rate, storages, 14-day trend via generate_series, stock health, at-risk lines via running-total window function, top customers), shown in the UI under "SQL". Insights derived in TS. UI `frontend/src/features/postgres-lab/dashboard/` (HTML/CSS charts, no chart lib; dataviz palette validated). Safe check script that rolls back: `backend/scripts/postgres-lab-dashboard-check.js`. Lab tables were found empty after "Clear all data" was pressed (not restorable; backup had been deleted).
- 2026-12-14: **Explanation pages pass.** New shared `app-plain-intro` box ("In simple words": analogy, why it exists, glossary, takeaways, common mistake; collapsible, state in localStorage) on 18 concept pages; all text in `frontend/src/shared/data/plain-intros.data.ts`. Fixed content errors: normalization 2NF/3NF steps (were wrong), GoF real-world examples (TS decorators ≠ Decorator, interceptors ≠ Adapter, no RequestInit builder, ComponentFactory removed, NgRx ≠ State), HTTP/3 "0-RTT" claim (1-RTT, 0-RTT only on resume), event loop "promises always beat setTimeout", hashing checksum trust caveat, DNS/TLS DoH defaults + OCSP/cert lifetime updates. `/patterns` renamed "MVC · MVP · MVVM" (was a duplicate "Design Patterns" name). Not visually checked (Cognito login).
