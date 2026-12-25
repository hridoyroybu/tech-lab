# Audit Findings (2026-12-11, commit 5344a7d)

Severity:
- **P0** — broken today or silently corrupts/loses data. Fix before building anything new.
- **P1** — must fix before the backend-heavy work, because the new work depends on it or would magnify it.
- **P2** — real improvement, safe to defer.
- **P3** — polish.

Items marked *(verify)* were inferred from reading code/config; Docker was not running during the audit, so they were not executed.

---

## A. Must fix (P0 / P1)

### Infrastructure & Docker

| # | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| A1 | P0 | `docker-compose.prod.yml:69` | Redis runs `maxmemory-policy allkeys-lru`. BullMQ stores queue state in Redis; under memory pressure LRU evicts job/lock keys → jobs vanish or get stuck. BullMQ docs require `noeviction`. | Split Redis: `redis-queue` (`noeviction`, AOF) for BullMQ/locks/rate limits; `redis-cache` (`allkeys-lru`, no persistence) for caching. |
| A2 | P0 | `frontend/nginx/nginx.conf:30` | Prod nginx proxies only `/api`, `/auth`, `/health`, `/socket.io`. The SPA also calls `/prod/*` (DataFlowHub), `/sse/*`, `/metrics/stream`, `/graphql`, `/cors-demo/*` → in prod they fall through to `index.html`. The whole DataFlowHub feature and SSE pages are broken in prod. | Add locations for every prefix; for SSE/streaming set `proxy_buffering off; proxy_cache off; proxy_read_timeout 1h;`; set `client_max_body_size` for uploads (nginx default is 1 MB, DFH allows 50 MB). |
| A3 | P0 | `docker-compose.prod.yml:34` | `backend` uses `env_file: .env` at repo root, which does not exist (only `backend/.env`). `docker compose -f docker-compose.prod.yml up` fails. Backend also has no `depends_on: dataflow-hub`. | Point to `./backend/.env` (or a root `.env` + `.env.example`), add dependency on `dataflow-hub: service_healthy`. |
| A4 | P0 *(verify)* | `backend/Dockerfile:29,39` | Production stage is Debian `bookworm-slim` but uses Alpine/BusyBox syntax `addgroup -S … adduser -S … -G` (Debian expects `--system`/`groupadd`), and the `HEALTHCHECK` uses `wget`, which bookworm-slim does not ship. Expected result: build fails, or container is always unhealthy → `frontend` (depends on `backend: service_healthy`) never starts. | Use `groupadd --system`/`useradd --system` (or the built-in `node` user), and a Node-based healthcheck (`node -e "fetch('http://localhost:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"`). |
| A5 | P1 | `backend/Dockerfile:32` | Production image copies `node_modules` from `dev-deps` → ships TypeScript, ts-node-dev and all devDependencies. | Add a `prod-deps` stage with `npm ci --omit=dev`. |
| A6 | P1 | both compose files | Postgres credentials hard-coded in YAML and repeated 6 times. | Move to env files / Docker secrets; one `.env.example` per service. |
| A7 | P1 | `dataflow-hub/src/index.ts:73` | Migrations run inside API boot, in one transaction, with no lock. With 2+ API replicas (needed for LB work) they race. | One-shot `migrate` service + `pg_advisory_lock`; API/worker `depends_on: migrate: service_completed_successfully`. |

### dataflow-hub correctness

| # | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| A8 | P0 | `services/csv-processor.service.ts:86,132` | `parser.on('readable', async () => { … await updateProgress … })`: while one loop is awaiting, another `readable` can start a second loop; `end` can fire and close the stringifiers while a loop is still writing (write-after-end / lost rows). No backpressure on `validStringifier.write()` → whole file can buffer in memory for large inputs. | `for await (const record of parser)` inside `stream.pipeline`, await `drain` when `write()` returns false, throttle progress updates by time (e.g. every 500 ms). |
| A9 | P0 | `queue/job.processor.ts:69`, `queue/queue.ts:12` | BullMQ retries 3× but the processor marks the DB job `failed` + `completed_at` on attempt 1. The UI shows "failed" while it is actually retrying; a later success flips it back. | Status `retrying` when `attemptsMade < attempts`; `failed` only in the final attempt (or in a `worker.on('failed')` handler that checks `attemptsMade`). Record attempt number in `job_events`. |
| A10 | P0 | `services/csv-processor.service.ts:216,226` | Retries are not idempotent: each attempt inserts new `processed_files` rows (no unique constraint) and rewrites output files. | `UNIQUE (job_id, file_type)` + `INSERT … ON CONFLICT DO UPDATE`; write to temp object then atomic rename/commit. |
| A11 | P1 | `services/job.service.ts:10-51` and every caller (`:62,:117,:149,:211`) | `getOrCreateUser` opens a transaction on every request (even reads). Two concurrent first requests from a new user → both miss → second `INSERT` violates `UNIQUE(external_id)` → 500. Also creates a duplicate org. | `INSERT … ON CONFLICT (external_id) DO NOTHING RETURNING *` then `SELECT`; cache the mapping in Redis/LRU. |
| A12 | P1 | `services/job.service.ts:213` | `DELETE /jobs/:id` while the job is processing → worker's later `UPDATE`/`INSERT job_events` hit FK errors; files on disk and the BullMQ job are never removed. | Soft delete or `cancel_requested` flag checked by the worker; remove BullMQ job; delete files asynchronously. |
| A13 | P1 | `routes/jobs.routes.ts:74` | `limit` is unbounded and `offset` unchecked → `?limit=10000000` makes a huge query. | Clamp `limit` to 1..100; switch to keyset pagination (`created_at,id`) for large tables. |
| A14 | P1 | `services/file-storage.service.ts`, compose volumes | Uploaded and processed files live on local disk shared via a Docker volume, so API and worker must run on the same host. This blocks horizontal scaling and the CDN/file-sharing work. | Move to S3-compatible object storage (MinIO in Docker; real S3 in cloud) with presigned URLs. |
| A15 | P1 | `services/csv-processor.service.ts:54` | Dedup uses an in-memory `Set` of every key → memory grows with file size (1M-row files). | For large files: stage rows into Postgres with `COPY` and dedup with SQL (`DISTINCT ON` / unique index), or use a Redis/Bloom filter set. |
| A16 | P1 | `src/index.ts`, `src/worker.ts` | API has no SIGTERM handling (in-flight requests dropped on deploy, pool not drained); worker closes but doesn't wait for health/readiness changes. | Graceful shutdown: stop accepting, mark readiness false, drain, close pool/Redis, exit. |
| A17 | P1 | `prod-proxy.routes.ts:65` vs `job.service.ts:27-41` | Tenancy is undefined: the gateway forwards `custom:org_id` from the JWT, but dataflow-hub ignores it and auto-creates a personal org per user. | Decide one source of truth (recommend: dataflow-hub/scale-hub own org membership; JWT only carries user id). |
| A18 | P1 | migrations | `idempotency_keys`, `audit_logs`, `webhook_deliveries`, `api_metrics` tables exist, and `Idempotency-Key` is forwarded by the gateway, but none of it is implemented. Uploads are not idempotent (double click = two jobs). | Implement idempotent upload using the checksum + Idempotency-Key; implement audit log writes; drop unused tables until needed. |

### Gateway (backend) security & correctness

| # | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| A19 | P1 | `backend/src/middleware/prod-rate-limit.ts:38,56` | `redis.pipeline()` is not atomic (not MULTI), and the request is added before the count is checked, so concurrent bursts can exceed the limit. `Retry-After` is a guess (`window/2`). Fails open silently. | Single Lua script (token bucket or sliding-window log) returning allowed/remaining/reset; emit `RateLimit-*` headers and an exact `Retry-After`; make fail-open vs fail-closed a config per route. |
| A20 | P1 | `backend/src/config.ts:33` | `GATEWAY_HMAC_SECRET` falls back to `'dev-secret-change-in-prod'` silently. | Required in production (`NODE_ENV=production` → throw). |
| A21 | P1 | `backend/src/routes/prod-proxy.routes.ts:34` | HMAC covers `timestamp:requestId:METHOD:path` only — not the query string or body. Inside the network, query params/body can be altered; there is no nonce store, so a captured request replays for 30 s. | Sign `METHOD\npath?query\nsha256(body)\ntimestamp\nrequestId` (stream-hash bodies or sign a `content-digest` header); keep a Redis `SET NX` of requestIds for the tolerance window. Longer term: mTLS between services. |
| A22 | P1 | `backend/src/http-logger.ts` + `routes/auth.routes.ts:36,83` | The global axios logger prints the first 300 chars of every request/response body. Cognito token exchange/refresh go through axios, so authorization codes, partial refresh tokens and partial ID/access tokens are written to stdout. | Disable body logging for auth endpoints (or entirely); use a structured logger with a redaction list. |

### Frontend completeness

| # | Sev | Where | Problem | Fix |
|---|---|---|---|---|
| A23 | P1 | `features/dataflow-hub/services/dfh-api.service.ts` | API service has no download or delete; the UI cannot download the processed clean/invalid files that the backend produces. | Add `download(id,type)` (blob or presigned URL) and `delete(id)`; add buttons on job detail. |
| A24 | P1 | `features/dataflow-hub/job-detail/dfh-job-detail.component.ts` | Job detail loads once; no polling/SSE, so progress never moves on screen. | SSE stream per job (or org) through the gateway (proxy already streams); fall back to polling with backoff. |
| A25 | P1 | `features/dataflow-hub/dataflow-hub.routes.ts:16` | `/dataflow-hub/upload` renders `DfhDashboardComponent`; `DfhUploadComponent` is dead code. | Route it or delete it. |
| A26 | P1 | `frontend/dist-hashing-check/`, `frontend/dist-profile-modal-check/` | 210 committed build-output files. | `git rm -r` and add `dist-*/` to `frontend/.gitignore`. |
| A27 | P2 | `.gitignore:14-15` | Root ignores `frontend/src/environment/…` (wrong folder name). Harmless today only because `frontend/.gitignore` has the correct path. | Fix the path or remove the duplicate rule. |

### Engineering hygiene (blocks safe iteration)

| # | Sev | Problem | Fix |
|---|---|---|---|
| A28 | P1 | Zero automated tests in all three packages; no CI; no ESLint/Prettier. | Vitest + Supertest for services, Testcontainers for Postgres/Redis/Redpanda integration tests, Playwright smoke for frontend; GitHub Actions running build + test + `docker compose config`. |
| A29 | P1 | Backend logs with `console.*`; dataflow-hub has a JSON logger but no log levels from env and no trace ids. | Pino logger in both, `LOG_LEVEL` env, OpenTelemetry trace/span ids in every line. |

---

## B. Can apply, but safe to skip for now (P2 / P3)

| # | Sev | Area | Improvement | Why it can wait |
|---|---|---|---|---|
| B1 | P2 | backend scaling | Most demo state is in-process memory: push subscriptions (`push.routes.ts:29`), rate-limit demo maps (`rate-limit.routes.ts:19-21`), Socket.io threads (`posts.socket.ts`), ACID accounts, metrics buffer. Running 2+ backend replicas would give each user different state. Socket.io would need `@socket.io/redis-adapter` + sticky sessions. | Backend stays single-replica; horizontal scaling is demonstrated in scale-hub instead. |
| B2 | P2 | backend | `mq.routes.ts:24` starts a BullMQ Worker inside the API process at import time. | Fine for a demo page; split only if backend gets replicas. |
| B3 | P2 | observability | `lib/metrics.ts` is an in-memory 500-entry buffer with O(n) recompute per poll. | Replace with `prom-client` + Prometheus when the `obs` profile lands. |
| B4 | P2 | auth | The whole stack needs real AWS Cognito; cannot run offline in Docker. | Optional `auth-local` profile with Keycloak (OIDC) and a config switch for JWKS/issuer. |
| B5 | P2 | backend | No `helmet`, no explicit body size limit, generic 500 handler without request id. | Add with structured logging work. |
| B6 | P2 | dataflow-hub | Progress estimate assumes 100 bytes/row. | Use bytes read / file size (exact and cheap). |
| B7 | P2 | dataflow-hub | `GET /jobs/:id` runs 3 sequential queries plus `getOrCreateUser`. | Fine at current volume; one query with `json_agg` later. |
| B8 | P2 | dataflow-hub | Webhooks on job completion (table exists). | Nice scenario for "at-least-once delivery + HMAC + retries"; schedule after scale-hub outbox exists so it can reuse it. |
| B9 | P2 | frontend | Hand-written charts. | Introduce uPlot only on the scale-hub pages where streaming charts are needed. |
| B10 | P3 | frontend | Angular 17 → 18/19 upgrade, signals-based components, zoneless. | No functional gain for the backend goal. |
| B11 | P3 | infra | Node 20 base images → Node 22 LTS; Postgres 15 → 17. | Do together with the Docker restructure, not separately. |
| B12 | P3 | security | nginx `X-XSS-Protection` header is obsolete; no CSP. | Add a CSP when the edge proxy is reworked. |
| B13 | P3 | infra | Redis licence changed in 2024; Valkey is a BSD drop-in. | Only matters for redistribution. |

---

## Resolved

Fix pass on 2026-12-11 (night), left **uncommitted** in the working tree for review. Replace "working tree" with the commit hash once committed. Verified by `tsc --noEmit` (backend, dataflow-hub), `npm test` (19 tests), and an Angular development build. **Docker verification (2026-12-11, morning):** dev and prod stacks built and run; `make smoke` (21 end-to-end checks) passed on both the dev (ts-node) and prod (compiled) dataflow-hub; nginx config exercised route-by-route with a temporary nginx container (SPA vs backend split, SSE unbuffered, 60 MB body limit, security headers); worker-crash drill passed (SIGKILL mid-job → stalled after ~30 s → reprocessed → exact row count, no duplicate outputs); all services stop cleanly in < 1 s. Only the prod **frontend image** is unbuilt, blocked by C1.

| # | Status | What changed |
|---|---|---|
| A1 | Fixed (working tree) | Redis `noeviction` + `maxmemory 128mb` in both compose files. Kept ONE Redis (not split) because of the laptop budget (ADR-007). |
| A2 | Fixed, verified in Docker | nginx proxies `/graphql` (POST only; GET serves the SPA page), `/cors-demo`, `/sse/*`, `/metrics`, `/prod/*`; streaming locations unbuffered; `client_max_body_size 60m`; `/health` without trailing slash now matches. |
| A3 | Fixed, verified in Docker | prod backend uses `./backend/.env`, depends on `dataflow-hub` healthy. |
| A4, A5 | Fixed, verified in Docker | backend Dockerfile: built-in `node` user, Node-fetch healthcheck, `prod-deps` stage via `npm prune --omit=dev`. Compose healthcheck switched off `wget` too. |
| A6 | Fixed | `POSTGRES_*` via `${VAR:-default}` + root `.env.example`; DB URL defined once per file (YAML anchor). |
| A7 | Fixed | `pg_advisory_xact_lock` in `runMigrations`; `MIGRATE_ON_BOOT` flag; `npm run migrate:prod`. (No extra one-shot container, to save RAM.) |
| A8 | Fixed + tested | `processCsv` uses `for await`, waits on `drain`, ends outputs after the last row; temp files renamed on success. |
| A9 | Fixed | statuses `retrying` / `failed` (final) / `cancelled`; CSV parse errors and missing input are `UnrecoverableError` (no wasted retries); processor no longer holds a pooled connection for the whole job. |
| A10 | Fixed | migration `002_reliability.sql`: unique `(job_id, file_type)`, upsert, stale rows removed; output paths derived from job id. |
| A11 | Fixed | `INSERT … ON CONFLICT DO NOTHING` + loser rollback; 60 s in-process cache (max 1000). |
| A12 | Fixed | soft delete (`deleted_at`); queued/delayed BullMQ job removed; running job stops at next progress tick and cleans files; API returns 204 or 202. |
| A13 | Fixed | `limit` 1..100, `offset` ≥ 0; `processingType` and `validationRules` validated. |
| A15 | Mitigated + tested | dedup stores a SHA-1 digest per key (bounded by `MAX_FILE_SIZE`). The full Postgres `COPY` approach stays a Phase 2 idea. |
| A16 | Fixed | API: `/health` → 503 while draining, `server.close()`, close queue/Redis/pool, forced exit after `SHUTDOWN_TIMEOUT_MS`. Worker: `worker.close()` + pool end. Containers run `node` directly so SIGTERM arrives. |
| A17 | Fixed | DataFlowHub owns org membership; gateway no longer sends `x-organization-id`. |
| A18 | Fixed | upload `Idempotency-Key` (per user, request hash, in_progress → 409, different request → 422, replay sets `Idempotent-Replayed: true`); frontend sends a key per upload. Unused tables still exist (audit_logs, webhook_deliveries, api_metrics). |
| A19 | Fixed | atomic Lua token bucket (Redis `TIME`), `RateLimit-*` + exact `Retry-After`, 500 ms Redis timeout, `failOpen` option. Not unit-tested (needs Redis). |
| A20 | Fixed | `GATEWAY_HMAC_SECRET` required when `NODE_ENV=production`. |
| A21 | Fixed + tested | HMAC v2 signs method, path+query, user id/email/role, content length; Redis `SET NX` nonce per request id (fails closed with 503). Body not hashed (streamed uploads). Test pins the format and checks both copies agree. |
| A22 | Fixed + tested | axios logger omits `/oauth2/token` bodies and redacts credential fields everywhere. |
| A23 | Fixed | download (blob + filename from `Content-Disposition`, exposed via CORS) and delete on job detail. |
| A24 | Fixed (polling) | job detail polls 1.5 s → 10 s backoff, pauses in hidden tabs, stops at terminal status. SSE remains optional. |
| A25 | Fixed | `/dataflow-hub/upload` routes to `DfhUploadComponent`; "Upload" tab added. |
| A26 | Fixed | `git rm` of both `dist-*` folders (212 files); `dist-*/` ignored. |
| A27 | Fixed | root `.gitignore` path corrected. |
| A28 | Partly fixed | `node --test` + ts-node (no new deps): 15 dataflow-hub tests, 4 backend tests; `.github/workflows/ci.yml` (typecheck, test, build, compose config). No ESLint yet; no DB/Redis integration tests yet. |
| A29 | Partly fixed | dataflow-hub logger honours `LOG_LEVEL`. Backend still uses `console.*`. |

### Reclassified after the laptop-only decision (ADR-007)

| # | New sev | Why |
|---|---|---|
| A14 | P2 | Local disk shared through a Docker volume is fine when everything runs on one laptop. Move to MinIO only when the files/CDN scenario is built. |

### New findings from the fix pass

| # | Sev | Where | Problem |
|---|---|---|---|
| C1 | P1 | `frontend/src/environments/environment.prod.ts` (local, git-ignored) | `ng build --configuration production` fails: the file does not export `firebaseConfig` / `VAPID_KEY`, which `main.ts` and `notification.service.ts` import. The prod frontend Docker image will not build until it does. Owner must update it (contains private config — not edited by Claude). |
| C2 | Fixed | `/prod` proxy now mounted before `express.json()`; a JSON POST to `/prod/*` returns promptly. |
| C3 | Fixed | `ts-node` is an explicit backend devDependency. |
| C4 | P3 | Dashboard (`dfh-dashboard.component.ts`) | Upload form there also sends an idempotency key (default argument), but recent-jobs list does not live-update; only job detail polls. |
| C5 | P2 | Cognito access tokens | Access tokens have no `email` claim, so `x-user-email` is usually empty and auto-created org names fall back to `user's Organization`. |
| C6 | Fixed | Dev hot reload never fired on Windows: file events from a Windows folder do not reach Linux containers. Dev compose runs `ts-node-dev --poll --interval 1000` directly (no npm wrapper: ~40 MB less per container, SIGTERM reaches node). |
| C7 | Fixed | Upload filter accepted any file whose client-sent MIME type was `text/csv` (e.g. `x.exe`). Now the `.csv` extension is required; content is validated by the parser. Found by `make smoke`. |
| C8 | Fixed | Race: a job deleted between the last progress tick and completion finished anyway and kept its files. Worker now completes with `WHERE deleted_at IS NULL` and cancels + cleans up when 0 rows match; `deleteJob` already decides from its own atomic `UPDATE … RETURNING status`. Covered by `make smoke`. |
| C9 | Fixed | Backend had no SIGTERM handler → as PID 1 it was SIGKILLed on every `docker compose stop`. Now closes Socket.io/HTTP, cuts SSE after 3 s, exits 0 (measured 0.6 s). |
| C10 | P2 | `dataflow-hub/Dockerfile` | dataflow-hub API + worker still run as root (kept so existing volumes stay writable, and dev + prod share the same volumes). To switch: `node` user in both dev and prod targets plus a one-time `chown -R 1000:1000` of the two volumes. |
| C11 | P3 | `frontend/nginx/nginx.conf` | No Content-Security-Policy header. Needs an allowlist for Cognito, Firebase and AWS SDK endpoints before it can be added safely. |
