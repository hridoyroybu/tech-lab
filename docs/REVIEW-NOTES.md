# Review notes — uncommitted work (2026-12-11)

Branch `feature/tech-hub-2.0`, nothing committed. 41 files modified, 212 build files deleted (staged), ~50 files added.
Full details per item: `.claude/skills/tech-lab-architect/references/audit-findings.md` (Resolved table) and `progress.md`.

## What changed

| Area | Summary |
|---|---|
| Docker | Redis can't evict queue jobs; memory caps on every container; ports bound to 127.0.0.1; nothing auto-starts; prod compose fixed (env file, start order, healthchecks); backend image runs as non-root without dev deps; Postgres creds via `.env.example`; dev hot reload fixed on Windows (`--poll`). |
| nginx (prod) | Routes `/prod`, `/sse/*`, `/metrics`, `/graphql` (POST), `/cors-demo`; streaming unbuffered; 60 MB upload limit. |
| dataflow-hub | CSV processing streams with backpressure (no lost rows, flat memory); proper retry/failed/cancelled statuses; no duplicate result rows; safe delete while running; upload idempotency key; input validation; `.csv` required; graceful shutdown; migration `002_reliability.sql`. |
| Gateway (backend) | Atomic Redis rate limiter with `RateLimit-*` headers; HMAC v2 signature + replay protection; secret required in prod; tokens redacted from logs; `/prod` mounted before JSON parser; clean SIGTERM shutdown; CORS exposes needed headers. |
| Frontend | Upload page routed; job page with live progress, download, delete; new status badges; committed `dist-*` folders removed. |
| Tests / CI | 51 unit tests (backend 8 + 1 Redis-only, dataflow-hub 15, scale-hub 28); `dataflow-hub/scripts/smoke-e2e.js` (21 checks); `.github/workflows/ci.yml`. |
| scale-hub (new) | `scale-hub/` + `mock-psp/`: 2 Postgres shards, 64 logical shards, payments with idempotency, PSP fault modes, reconciler that finishes payments cut off mid-way, double-entry ledger + invariants. `scale` compose profile. Drill: 27 checks. |
| scale-hub slice 2 | Redpanda (Kafka-compatible broker) + `scale-events` worker: outbox relay publishes payment events, a consumer builds a stats projection, ignores duplicate deliveries (inbox) and sends bad messages to a dead-letter queue. Payments keep working while Redpanda is down. `GET /admin/pipeline`. Drill now 32 checks. |
| scale-hub slice 3 | Gateway route `/scale/*` (login required, request signed like `/prod`, own secret). HAProxy load balancer in front of **2 API replicas**; a crashed replica is invisible to the client (LB re-sends, idempotency key makes it a replay); rolling restart drops 0 requests. Users only see their own wallets. |
| scale-hub slice 4 | Frontend **Scale Hub** section (`/scale-hub`): control center, payments sandbox with failure switches, shard map, event pipeline, load page. |
| scale-hub slice 5 | Overload protection per replica (load shedding, card-processor bulkhead + circuit breaker), `GET /admin/load`, **k6** load tests (`scale-hub/loadtest/payments.js`). |
| Cleanups | Prod compose has its own name (`tech-lab-prod`) → own volumes and images; dataflow-hub prod image runs as non-root; CSP header in prod nginx; backend logs are JSON lines (`backend/src/lib/logger.ts`) and no longer print a generated VAPID private key; CI adds a Redis-backed test job and a Docker drill job. |
| scale-hub labs | Page `/scale-hub/labs`. **Shard move** live between nodes (writes paused ~100–300 ms). **Read replica** of node 0 with strong / eventual / read-your-writes reads. **Cache** (Redis) with stampede protection. **Network faults** via toxiproxy (partition, blackhole, latency) — shows the CAP trade-off. **Files** (profile `files`): resumable uploads to an S3-compatible store + CDN share links that expire. |
| Skill | `.claude/skills/tech-lab-architect/` — architecture, audit, roadmap, decisions, progress log. |

Also done on your machine: pulled `ghcr.io/shopify/toxiproxy:2.9.0`, `chrislusf/seaweedfs:3.80` and `nginx:1.27-alpine`; new volumes `scale_replica0_data`, `scale_files_data`; rebuilt the dev images `tech-lab-backend` / `tech-lab-dataflow-hub*` (they had been overwritten by prod builds); pulled `haproxy:2.9-alpine` and `grafana/k6:0.54.0` (107 MB); load tests left ~300 MB in the scale volumes; pulled `redpandadata/redpanda:v24.2.7` (619 MB) and created volume `scale_redpanda_data`; test data removed from the dev DB (only `smoke-*` users); built Docker images; created `scale_shard0/1_data` volumes; `npm install` in scale-hub; backend `node_modules` lost 319 stray packages (nothing depended on them).

## How to see the changes

```powershell
git status
git diff --stat
git diff -- dataflow-hub/src/queue/job.processor.ts
```

## How to verify (PowerShell)

1. Static checks (no Docker), in each of `backend`, `dataflow-hub`, `scale-hub`: `npm run typecheck` then `npm test`.
2. Dev stack: `docker compose up -d --build`, then the smoke test:
   `cmd /c "docker compose exec -T dataflow-hub node - < dataflow-hub\scripts\smoke-e2e.js"` → `ALL PASSED`.
3. UI: `cd frontend; npm start` → http://localhost:4200/dataflow-hub/upload, sign in, upload a CSV, watch the job page, download, delete.
4. scale-hub: `docker compose --profile scale up -d --build scale-lb scale-reconciler scale-events`, then
   `cmd /c "docker compose exec -T scale-events node - < scale-hub\scripts\drill.js"` → `ALL PASSED`.
   Load test: `docker compose --profile loadtest run --rm k6 run payments.js` (more scenarios at the top of `scale-hub/loadtest/payments.js`). HAProxy stats: http://127.0.0.1:8404.
   UI: start the dev stack (`docker compose up -d`) + `cd frontend; npm start`, sign in, open http://localhost:4200/scale-hub.
   Labs: everything above plus `docker compose --profile scale --profile files up -d objectstore scale-cdn` for the files lab; the drill then runs all 16 sections. Object store: http://127.0.0.1:9000, CDN: http://127.0.0.1:8090.
   Outbox demo: `docker compose --profile scale stop redpanda`, make a payment, see the backlog at http://127.0.0.1:3200/admin/pipeline, `docker compose --profile scale start redpanda`, backlog drains.
5. Stop everything: `docker compose --profile scale --profile files down`, then quit Docker Desktop to free RAM.

Warnings:
- Prod now has its own volumes, so its data starts empty. Dev and prod both use host ports 3000/3100, so still run one at a time.
- `docker compose ... down -v` deletes **all** project volumes, including your dataflow-hub data. To reset only scale-hub: stop it, then `docker volume rm tech-lab_scale_shard0_data tech-lab_scale_shard1_data tech-lab_scale_replica0_data tech-lab_scale_files_data`.

## What's left

- **Needs you:** add `firebaseConfig` and `VAPID_KEY` exports to `frontend/src/environments/environment.prod.ts` (the prod frontend image fails without them); decide whether dev and prod should share data.
- **Known open items:** no ESLint; dashboard list not live; Cognito tokens carry no email; CSP checked on the home page only (not the logged-in pages that use Firebase/AWS); the new CI jobs haven't run on GitHub yet; the dev dataflow-hub container still runs as root.
- **scale-hub:** all 5 slices built. The new UI pages compile but I could not click through them (they need your login). Direct calls on 127.0.0.1:3200 are still allowed without the gateway in dev (`REQUIRE_GATEWAY=false`) so drills and k6 work.

## What I'd do next

1. You: sign in and try `/scale-hub` and `/scale-hub/labs` (tell me what looks wrong).
2. Commit when you're happy with it.
3. ~~Cleanups and optional labs~~ done.
