# Codebase Map (as of 2026-12-11, commit 5344a7d)

## Repository layout

```
tech-lab/
├── backend/            Server 1 — Express gateway + demo APIs (TS, ~4.4k LOC)
├── dataflow-hub/       Server 2 — async CSV processing (TS, ~1.7k LOC)
├── frontend/           Angular 17 SPA (~45 feature pages)
├── docker-compose.yml       dev: backend, dataflow-hub, dataflow-hub-worker, redis, postgres
├── docker-compose.prod.yml  prod: + frontend (nginx); backend no longer publishes ports
├── Makefile            dev / prod / down / logs / clean
├── docs/               INVENTORY-HUB.md, REVIEW-NOTES.md; INTERVIEW-PREP.md is git-ignored (personal)
└── tools/              (git-ignored) PDF builder for docs/INTERVIEW-PREP.md
```

There are no tests, no CI workflows, no linters configured in any package.

## Request flows

```
Browser ──(Bearer Cognito access token)──► backend :3000
   │                                         │
   │   /api/*      verifyToken → demo routers (most state in-memory)
   │   /prod/*     verifyToken → prodRateLimit(100/60s, Redis ZSET) → prod-proxy
   │                    │  strips Authorization, adds x-user-*, x-request-id,
   │                    │  x-gateway-timestamp, x-gateway-hmac = HMAC(ts:reqId:METHOD:path)
   │                    ▼
   │               dataflow-hub :3100  gatewayGuard → requestContext → /jobs
   │                    │  multer → ./uploads (shared Docker volume)
   │                    │  INSERT jobs/uploaded_files/job_events → BullMQ "csv-processing"
   │                    ▼
   │               dataflow-hub-worker  csv-parse stream → ./processed/*_valid.csv, *_invalid.csv
   │
   │   /sse/*, /metrics/*, /cors-demo/*   (no auth; mounted before cors())
   │   /graphql    graphqlAuth
   │   socket.io   io.use() verifies access + id token; rooms for public/private threads
   └── Cognito Hosted UI ↔ /auth/token, /auth/refresh (code + PKCE exchange via axios)
```

## backend/ (Server 1)

- Entry: `src/index.ts` — metrics middleware, cors-demo, sse, metrics (pre-auth); `cors()`, `express.json()`; `/health`, `/auth`, `/api` (all behind `verifyToken`), `/prod` proxy, `/graphql`; Socket.io; Redis pub/sub relay to Socket.io; starts 3 fake upstream servers (3001–3003) for the LB demo.
- Config: `src/config.ts` — required: `COGNITO_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, `COGNITO_DOMAIN`, `FRONTEND_URL`, `JWT_ISSUER`. Optional: AWS creds/table/bucket, `DATAFLOW_HUB_URL`, `GATEWAY_HMAC_SECRET` (falls back to a default!), `POSTGRES_LAB_DATABASE_URL` (indexing demo), `INVENTORY_HUB_URL`, `INVENTORY_HMAC_SECRET`.
- Auth: `src/auth/cognito.ts` (jose remote JWKS; access vs id token check), `src/auth/middleware.ts`.
- Libs: `lib/redis.ts` (client + subscriber singletons), `lib/indexing-lab-pool.ts` (connection of the indexing page), `lib/metrics.ts` (in-memory 500-entry buffer), `lib/upstream-servers.ts` + `lib/lb-algorithms.ts` (LB demo), `lib/dynamodb.ts`.
- Middleware: `metrics.middleware.ts`, `prod-rate-limit.ts` (Redis sorted-set sliding window, fail-open).
- Routes under `/api`: dynamodb, s3, redis, lambda, n-plus-one, acid (in-memory accounts), http-demo, push (in-memory subscriptions), rate-limit (in-memory maps: token bucket/fixed/sliding), indexing (real Postgres), server-security, sql-injection (better-sqlite3 in-memory), http-cache, mq (BullMQ queue **and worker in the API process**), lb, concurrency (Redis locks with Lua).
- Sockets: `sockets/posts.socket.ts` — threads/replies stored in arrays (max 100/1000).
- Dockerfile: multi-stage on `node:20-bookworm-slim` (dev-deps → builder → development / production).

## dataflow-hub/ (Server 2)

- API entry `src/index.ts`: request-id → request log → `/health` (pre-guard) → json → `gatewayGuard` → `requestContext` → `/jobs` → `/echo` → errorHandler. Runs migrations on boot.
- Worker entry `src/worker.ts`: BullMQ Worker on `csv-processing`, concurrency `WORKER_CONCURRENCY` (3).
- DB: `src/db/pool.ts` (pg Pool max 20), `src/db/migrate.ts` (single transaction, `schema_migrations` table), `migrations/001_initial.sql`.
- Tables: `organizations`, `external_user_mapping`, `jobs`, `job_events`, `uploaded_files`, `processed_files`, `audit_logs`*, `idempotency_keys`*, `webhook_deliveries`*, `api_metrics`* (*= created but never used by code).
- Job status machine (types/index.ts): `uploaded → queued → processing → generating_result → completed | failed`.
- Processing types: `validation`, `dedup` (in-memory Set of keys), `transform` (trim + lowercase email).
- Endpoints: `POST /jobs/upload` (multipart `file`, `processingType`, `validationRules` JSON), `GET /jobs?limit&offset`, `GET /jobs/:id` (with events + processed_files), `DELETE /jobs/:id`, `GET /jobs/:id/download/:type(clean|invalid)`, `GET /health`, `GET /echo`.
- Files: local disk `UPLOAD_DIR=./uploads`, `PROCESSED_DIR=./processed` — shared between API and worker containers through named volumes.
- Env: `DATABASE_URL`*, `GATEWAY_HMAC_SECRET`*, `REDIS_URL`, `PORT`, `GATEWAY_TIMESTAMP_TOLERANCE` (30s), `MAX_FILE_SIZE` (50MB), `UPLOAD_DIR`, `PROCESSED_DIR`, `WORKER_CONCURRENCY`.

## frontend/

- Angular 17 standalone components, `provideHttpClient(withInterceptors([authInterceptor]))`, lazy `loadChildren` per feature, `authGuard` on almost all pages.
- Core: `core/auth` (Cognito PKCE flow, token storage, refresh), `core/http/auth.interceptor.ts` (adds Bearer access token unless already set), `core/socket`, `core/push`, `core/aws` (Cognito Identity Pool creds for direct S3/DynamoDB), `core/theme`.
- Feature catalogue lives in `shared/data/features.data.ts` (title, description, route, tags, group, `simulated` flag). Groups: frontend, browser APIs, networking/HTTP, security, database, backend, AWS, patterns.
- Lesson building blocks: `shared/components/diagrams` (class, sequence and flow diagrams from data), `shared/components/code-view`, `shared/components/inline-text`, `shared/styles/lesson.scss`. Used by `low-level-design`, `solid` and `design-patterns`.
- DataFlowHub UI: `features/dataflow-hub/` — layout, dashboard (health + upload + recent jobs + sample CSV), job-list, job-detail, `services/dfh-api.service.ts` (base `${apiBaseUrl}/prod`). `upload/dfh-upload.component.ts` exists but is **not routed**.
- Environments: `environment.ts` (dev, `apiBaseUrl: http://localhost:3000`), `environment.prod.ts` (`apiBaseUrl: ''`, relies on nginx proxy). Both git-ignored; `env.example.ts` is the template.
- Prod serving: `frontend/Dockerfile` (ng build → nginx 1.27-alpine, non-root) + `nginx/nginx.conf` (proxies `/api|/auth|/health` and `/socket.io` only).
- No chart library; visuals are hand-built SVG/CSS.
- Committed build output: `frontend/dist-hashing-check/`, `frontend/dist-profile-modal-check/` (should not be in git).

## Data stores in use

| Store | Used by | Notes |
|---|---|---|
| Postgres `dataflow_hub` db | dataflow-hub tables; backend `indexing_lab` schema (indexing demo) | single instance, creds hard-coded in compose |
| Redis | BullMQ (dfh + backend mq demo), rate limiting, pub/sub demo, concurrency locks, redis demo | single instance; prod config `allkeys-lru` (unsafe for BullMQ) |
| SQLite in-memory | sql-injection demo | per process |
| AWS DynamoDB / S3 / Lambda / Cognito | aws demo pages, auth | requires real AWS account — stack cannot run fully offline |
| Firebase | push demo (FCM) | external |

## scale-hub (added 2026-12-11, slice 1)

| Path | What |
|---|---|
| `scale-hub/src/main.ts` | Role switch: `api` (migrates first unless `MIGRATE_ON_BOOT=false`), `reconciler`, `migrate` |
| `scale-hub/src/platform/shard-router.ts` | `logicalShardFor` (sha256 → mod 64), cached shard map, `tx()` retries once on WRONG_SHARD |
| `scale-hub/src/platform/migrate.ts` | Creates catalog DB, applies `migrations/{catalog,shard}`, seeds shard_map, syncs `owned_shards` |
| `scale-hub/src/domains/payments/` | `state.ts` (machine), `psp-client.ts` (timeout ⇒ unknown), `payment.service.ts` (`createPayment`, `transition` = exactly-once credit) |
| `scale-hub/src/domains/ledger/invariants.ts` | Per-node correctness checks + PSP cross-check |
| `scale-hub/src/roles/{api,reconciler}.ts` | HTTP routes / reconcile loop (advisory-lock leader, partitions, invariants) |
| `scale-hub/scripts/drill.js` | 27-check end-to-end drill (`make scale-drill`) |
| `mock-psp/server.js` | Zero-dep PSP simulator; fault modes via `PUT /admin/mode` |

API (port 3200, localhost only): `POST /accounts`, `GET /accounts/:id`, `GET /accounts/:id/ledger`, `POST /accounts/:id/payments` (Idempotency-Key required; 201 final / 202 pending / 200 replay), `GET /accounts/:id/payments[/:pid]`, `GET /admin/shards`, `GET /admin/payments?status=`, `GET /admin/invariants`, `GET|PUT /admin/psp/mode`, `GET /health/live|ready`.

## inventory-hub (added 2026-12-15)

NestJS + TypeORM, one image with roles `api` (×2 behind HAProxy :3400), `worker`, `migrate`. Databases on 127.0.0.1: catalog :5450, shard 0 :5451, shard 1 :5452, plus one read copy per shard; cache Redis :6391. Reached through the gateway at `/inventory` (login, verified email, rate limit, HMAC). Folder guide: `docs/INVENTORY-HUB.md`.
