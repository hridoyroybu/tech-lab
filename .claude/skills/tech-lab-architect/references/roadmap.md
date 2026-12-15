# Roadmap

Each phase ends in something runnable with `docker compose` and a visible page. Tick phases with the commit that completed them.

## Phase 0 — Stabilise what exists (audit P0s)  ◐ code done and verified in Docker 2026-12-11 (uncommitted); pending: owner fixes C1 (local environment.prod.ts) so the prod frontend image builds
- A1 split Redis (queue noeviction / cache lru) · A2 edge nginx routes + SSE + upload size · A3 prod env file + dependencies · A4/A5 backend Dockerfile (user, healthcheck, prod deps) · A8–A10 CSV processor stream + retry semantics + idempotent outputs · A26 remove committed dist folders.
- **Exit:** `make prod` brings every service healthy; DataFlowHub upload → process → download works through the prod edge; a 200k-row CSV processes with flat worker memory.

## Phase 1 — Foundations for scale (audit P1s)  ◐ most items done 2026-12-11; open: unified compose profiles, backend structured logging, ESLint, DB/Redis integration tests (Testcontainers needs Docker — run sparingly on the laptop)
- Unified `compose.yaml` with profiles and one-shot `migrate` containers (A6, A7).
- Pino logging + redaction (A22, A29); HMAC v2 with query/body digest + nonce (A20, A21); Lua token-bucket rate limiter with `RateLimit-*` headers (A19).
- dataflow-hub: user mapping upsert (A11), safe delete/cancel (A12), pagination clamp (A13), graceful shutdown (A16), tenancy decision (A17), idempotent upload (A18).
- Frontend DFH: download/delete, live progress SSE, upload route (A23–A25).
- Test harness: Vitest + Supertest + Testcontainers; GitHub Actions running build, tests, `docker compose config` (A28).
- **Exit:** CI green; dataflow-hub has integration tests for upload→complete, retry, delete-while-processing.

## Phase 2 — Object storage, CDN, big files  ☐
- MinIO + init container; dataflow-hub on S3 API (A14); presigned multipart uploads; share links; edge `proxy_cache` CDN.
- 1M-row CSV path with `COPY` + set-based validation (A15, S11).
- **Exit:** S10 and S11 pass their acceptance criteria.

## Phase 3 — scale-hub skeleton  ◐ slice 1 done 2026-12-11: service + roles, 2 shards + catalog, shard map/router, WRONG_SHARD guard, health live/ready, graceful shutdown. Open: HAProxy/replicas, PgBouncer, gateway route, OTel, frontend
- `scale-hub` repo folder, role switch, config, OTel, health live/ready, graceful shutdown, gateway-guard, HAProxy with 3 replicas, `/scale/*` route in the gateway.
- Catalog DB + 2 shard primaries + PgBouncer; shard map + router; migrations per shard.
- Frontend `/scale-hub` control center with live topology.
- **Exit:** requests visibly spread across replicas; rows land on the right shard; rolling restart drops nothing (S12).

## Phase 4 — Payments, outbox, Redpanda (headline)  ◐ slice 1 done 2026-12-11: payments state machine, idempotency, mock-psp with fault modes, reconciler (leader lock), double-entry ledger + invariants, outbox rows written. Open: Redpanda + relay + consumers/inbox/DLQ, toxiproxy, frontend sandbox
- Redpanda + topics init; outbox relay with leader election; inbox dedupe; DLQ + replay.
- Payments state machine, idempotency keys, mock-psp with fault modes, reconciler, ledger double entry + invariant checker; toxiproxy wiring.
- Frontend payments sandbox with fault switches.
- **Exit:** S1 F1–F9, S3, S8, S9 pass automatically in CI (Testcontainers) and in the UI.

## Phase 5 — Load and overload  ☐
- loadgen + k6 scripts; modes A–D; async ingest path with batch writer; bulkheads, load shedding, circuit breaker.
- Observability profile (Prometheus, Grafana, Jaeger, Loki) and native charts in the UI (uPlot).
- **Exit:** S2 run of 1M requests completes with zero code-caused 5xx and exact persisted counts; dashboards show lag build-up and drain.

## Phase 6 — Data distribution deep-dives  ☐
- Replicas + read policies + RYW tokens (S7); partitioning + archive to MinIO; cache lab (S4); hot shard + live resharding (S5, S6); cross-shard saga vs 2PC (S15); tenant fairness (S14); fencing tokens (S13).
- **Exit:** each scenario page has passing invariants.

## Later / optional
- Keycloak `auth-local` profile (offline stack) · mTLS between services · Debezium CDC instead of polling relay · Patroni automatic failover · Redis Cluster for cache · Kubernetes manifests/Helm generated from compose · backend multi-replica with Socket.io Redis adapter (B1).
