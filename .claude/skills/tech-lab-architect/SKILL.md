---
name: tech-lab-architect
description: Architecture knowledge base for the tech-lab monorepo (Angular frontend, Express gateway "backend", dataflow-hub CSV service, planned scale-hub backend-heavy service). Use when working on tech-lab architecture, dataflow-hub, scale-hub, Docker topology, backend scenarios (payments interrupted mid-flight, 1M-request load tests, sharding, partitioning, caching, rate limiting, CAP, message queues, CDN/file sharing), when planning or reviewing features, or when asked to refresh/update the tech-lab audit.
---

# Tech Lab — Lead Architect Knowledge Base

This skill holds the current architectural understanding of `tech-lab`, the audit of what is broken or missing, and the approved design for the backend-heavy expansion. **Read the reference file that matches the task before acting; do not re-derive it from scratch.**

Last full audit: **2026-12-11** at commit `5344a7d` (branch `feature/tech-hub-2.0`). A fix pass for the must-fix list followed the same night (uncommitted at time of writing) — see "Resolved" in `audit-findings.md`.

Tests: `docs/TESTING.md` has every command and the pattern to follow. In the repo root: `npm test` (unit), `test:integration` (throwaway databases, `docker-compose.test.yml`), `test:ui`, `test:online`, `test:watch`, `test:e2e` (real login), `test:aws` (real DynamoDB, at most 5 items, deletes them again), `test:all`. All other tests are blocked from reaching AWS (free tier). All steps live in `scripts/ci/jobs.mjs`. GitHub: `ci.yml` (frontend), `deploy-pages.yml` (same tests, then publish), `backend-tests.yml` (skipped until the repo Variable `RUN_BACKEND_TESTS` is `true`). Drills against the running system: `make smoke` (dataflow-hub, inside the container so the gateway secret never leaves it), `make scale-up` / `make scale-drill` / `make scale-down`, `make inventory-drill`. Test data from smoke runs uses user ids starting `smoke-`.

## What tech-lab is

A learning / interview-prep lab. Each frontend feature page demonstrates one engineering concept against a real (or simulated) backend. Three deployables today:

| Service | Stack | Port | Role |
|---|---|---|---|
| `frontend/` | Angular 17 standalone, nginx in prod | 4200 dev / 8080 prod | ~45 concept pages, lazy routes, Cognito login |
| `backend/` ("Server 1") | Express + TS, Socket.io, GraphQL, BullMQ, pg, ioredis, AWS SDK | 3000 (+3001–3003 fake LB upstreams) | API gateway: Cognito JWT verify, demo routes `/api/*`, signed proxy `/prod/*` to dataflow-hub |
| `dataflow-hub/` ("Server 2") | Express + TS, BullMQ, pg, multer, csv-parse | 3100 | Multi-tenant async CSV processing: API + separate worker process |
| infra | Postgres 15, Redis 7 | 5432 / 6379 | Shared by backend demos and dataflow-hub |

## Approved direction (decided 2026-12-11 with the user)

1. **Keep dataflow-hub** as the bulk-ingestion bounded context. Fix it (see audit) and upgrade it (object storage, COPY-based ingest, 1M-row files).
2. **Add a new service `scale-hub`**: one TypeScript codebase, one image, several roles (`api`, `worker`, `outbox-relay`, `reconciler`, `loadgen`), each scaled independently. It is a *backend-scenarios platform*: thin domains (payments, ledger, files) that exist to exercise real backend problems.
3. **Broker:** Redpanda (Kafka API) for event streaming. BullMQ stays for job queues.
4. **Sharding:** application-level — 64 logical shards → N physical Postgres primaries via a shard map, plus native partitioning and a streaming replica per shard.
5. **Language:** TypeScript/Node for everything backend.
6. **Everything runs in Docker Compose**, split by profiles (`core`, `scale`, `obs`, `load`).
7. **Laptop-only, learning scale (ADR-007, binding):** nothing auto-starts, every container is memory-capped, full lab ≈ 6 GB, bounded disk, 127.0.0.1 ports, prefer zero-dependency solutions. Do not design for real production scale.

## Reference files (load the one you need)

| File | Use it for |
|---|---|
| [references/progress.md](references/progress.md) | **Read first when resuming:** what was built most recently, what's verified, what's next |
| [references/codebase-map.md](references/codebase-map.md) | Where things live: services, routes, env vars, data stores, request flows, feature catalogue |
| [references/audit-findings.md](references/audit-findings.md) | **Must-fix** (P0/P1) and **can-skip-for-now** (P2/P3) lists with file:line evidence |
| [references/scale-hub-hld.md](references/scale-hub-hld.md) | High-level design of scale-hub: components, data model, sharding, partitioning, replication, caching, rate limiting, LB, MQ/outbox, CDN/files, CAP, observability |
| [references/scenarios.md](references/scenarios.md) | Problem→solution scenarios (payment cut mid-flight, 1M requests, stampede, hot shard, resharding, partition, DLQ…) with fault-injection points and acceptance criteria |
| [references/frontend-support.md](references/frontend-support.md) | Frontend pages, services and infra needed to drive and visualise the backend |
| [references/docker-topology.md](references/docker-topology.md) | Compose layout, profiles, networks, resource budget, healthchecks, image choices |
| [references/roadmap.md](references/roadmap.md) | Phased delivery plan with exit criteria |
| [references/decisions.md](references/decisions.md) | ADR log — why each choice was made, and what would change it |

## Working rules for this repo

- Gateway pattern is load-bearing: browser → `backend` (verifies Cognito JWT) → HMAC-signed internal headers → `dataflow-hub` / `scale-hub`. Internal services never verify JWTs; they verify the gateway HMAC (`dataflow-hub/src/middleware/gateway-guard.ts`). New services reuse this.
- One image, many roles: services expose `npm run <role>` and compose picks the command (as dataflow-hub does with `api` + `worker`).
- Money is integer minor units (`bigint`), never floats. IDs are UUIDv7 (time-ordered, index friendly).
- Every write endpoint that can be retried takes an `Idempotency-Key`.
- Every state change that other components must learn about goes through the **transactional outbox**, never a direct publish after commit.
- Migrations run as a one-shot `migrate` container, never inside API boot, and take a Postgres advisory lock.
- Redis used by BullMQ must be `maxmemory-policy noeviction`. Cache Redis is a separate instance.

## How to keep this skill up to date

When asked to refresh the audit or after significant work lands:

1. `git log --oneline 5344a7d..HEAD` (replace with the "Last full audit" commit above) and `git diff --stat` over that range to see what moved.
2. Re-check every open item in `audit-findings.md`: grep the cited file:line; mark items **Fixed (commit)** or update the line numbers. Do not delete fixed items — move them to the "Resolved" table so history stays.
3. If new services, routes, env vars, or compose services appeared, update `codebase-map.md` and `docker-topology.md`.
4. If a design choice changed, add a new ADR to `decisions.md` (never rewrite an old one; mark it Superseded).
5. Tick roadmap phases in `roadmap.md` with the commit that completed them.
6. Update the "Last full audit" date/commit at the top of this file.
7. Quick health checks worth re-running:
   - `grep -n "maxmemory-policy" docker-compose*.yml` → must be `noeviction` on the queue Redis.
   - `grep -n "location" frontend/nginx/nginx.conf` → every backend prefix the SPA calls must be proxied.
   - `grep -rn "console.log" backend/src | wc -l` → trending down once structured logging lands.
   - `docker compose --profile core config -q` and `docker compose --profile scale config -q` → compose files valid.
