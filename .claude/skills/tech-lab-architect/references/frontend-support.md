# Frontend Support for the Backend Work

Principle: the frontend is a **control panel and observatory** for the backend. It starts scenarios, injects faults, and visualises what the backend does. It never fakes backend behaviour.

## 1. Fixes needed in existing frontend (from the audit)

- DataFlowHub: add download (clean/invalid) and delete to `dfh-api.service.ts` and job detail (A23); live progress via SSE (A24); route or delete `DfhUploadComponent` (A25).
- Remove committed `dist-*` folders (A26).
- Prod nginx must proxy every prefix the SPA calls (A2) — this moves into the new `edge` nginx.

## 2. Shared infrastructure to add (in `frontend/src/core/`)

| Piece | Why |
|---|---|
| `AuthorizedEventSource` (fetch + `ReadableStream` SSE parser, auto-reconnect with `Last-Event-ID`, backoff) | Native `EventSource` cannot send `Authorization`; today SSE routes are mounted *before* auth for that reason. New streams must be authenticated. Alternative: short-lived SSE ticket (`POST /scale/stream-tickets` → `?ticket=`) — choose one, use it everywhere. |
| `idempotencyInterceptor` | Adds `Idempotency-Key` (UUIDv7) to POST/PUT/PATCH marked as retryable; reuses the same key across retries of one logical action. |
| `retryInterceptor` | Retries 429/503/network errors with exponential backoff + jitter, honours `Retry-After`, caps attempts; switchable to "naive client" mode for S3. |
| `requestIdInterceptor` + error toast showing `x-request-id` / trace id | Ties a UI error to logs and traces ("open trace in Jaeger"). |
| `ScaleApiService` (typed client for `/scale/*`) | One place for endpoints and DTOs. Consider generating types from scale-hub's OpenAPI/zod schemas. |
| Streaming chart component (uPlot) | Live RPS/latency/lag charts with thousands of points; uPlot is tiny and fast. Only used on scale-hub pages. |
| Multipart uploader (Web Worker for hashing + part upload, resumable) | S10 big uploads directly to MinIO via presigned part URLs; progress per part; resume after reload using stored uploadId. |

## 3. New feature area: `/scale-hub` (lazy loaded, auth guarded, add to `features.data.ts`)

| Route | Page | Talks to |
|---|---|---|
| `/scale-hub` | **Control center** — live topology diagram (services, replicas, shards, broker, caches) coloured by health; key SLO tiles | `/scale/topology` (SSE) |
| `/scale-hub/payments` | **Payments sandbox** (S1, S3, S9) — create payment, fault switches F1–F9, state-machine diagram, event timeline, balances, invariants panel, trace link | `/scale/payments`, `/scale/scenarios/payment-*` |
| `/scale-hub/load` | **Load test console** (S2, S12) — form (scenario, target RPS, duration, mix, mode A/B/C/D), live charts, per-replica and per-shard heatmaps, run history and comparison | `/scale/load-tests` |
| `/scale-hub/shards` | **Shard explorer** (S5, S6, S15) — shard map, rows/QPS per logical shard, move-shard wizard, transfer saga vs 2PC | `/scale/shards` |
| `/scale-hub/consistency` | **CAP lab** (S7) — replication mode toggle, partition switch, replica lag gauge, read-policy comparison | `/scale/consistency` |
| `/scale-hub/cache` | **Cache lab** (S4) — hit ratio, stampede protection toggle, staleness window | `/scale/cache` |
| `/scale-hub/events` | **Event stream** (S8) — topic tail, consumer lag per partition, DLQ list + replay | `/scale/events` |
| `/scale-hub/files` | **Files & CDN** (S10) — resumable upload, share links with expiry, CDN HIT/MISS | `/scale/files`, `/cdn/*` |
| `/scale-hub/rate-limits` | **Fairness lab** (S14) — tenants, quotas, per-tenant latency | `/scale/tenants` |
| `/scale-hub/chaos` | **Chaos panel** — toxiproxy toxics, kill/restart role (admin only) | `/scale/chaos` |

Each page follows one layout: *Explain* (short concept card) → *Run* (controls) → *Observe* (live visuals) → *Verify* (invariants with pass/fail) → *Learn more* (links to Grafana/Jaeger and to the dev-guide entry).

## 4. Environment / build

- `environment*.ts`: add `scaleApiPrefix: '/scale'`, `cdnBase: '/cdn'`, `grafanaUrl`, `jaegerUrl` (optional links).
- All new calls go through the gateway (`apiBaseUrl`), so the existing auth interceptor applies.
- Keep pages lazy so the initial bundle budget in `angular.json` is not affected by uPlot.
