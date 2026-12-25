# scale-hub — High-Level Design

> Status: **approved direction, not built** (2026-12-11). TypeScript/Node, Redpanda, application-level sharding, Docker Compose.

## 1. Purpose and non-goals

scale-hub is a **backend-scenarios platform**. It hosts thin domains (payments + ledger, files, load tests) whose job is to exercise real production problems with real infrastructure, and to expose what happens to the frontend.

Goals:
- Every mechanism is the real thing (real shards, real replication, real broker, real object store, real LB), not a `setTimeout` simulation.
- Every failure can be **injected on demand** and its recovery **observed** (traces, metrics, timeline).
- Correctness invariants are checkable at any time (ledger balances, no double charge, no lost event).

Non-goals: a real payments business, PCI scope, multi-region deployment, Kubernetes (designed to be portable to it later).

## 2. Context diagram

```mermaid
flowchart LR
  U[Browser / Angular] -->|HTTPS| EDGE[edge: nginx\nTLS, CDN cache, edge rate limit]
  EDGE -->|/api /auth /prod /scale| GW[backend gateway\nCognito JWT verify\nLua token bucket\nHMAC signing]
  EDGE -->|/cdn/*| CDN[(nginx proxy_cache)] --> OBJ[(MinIO / S3)]
  GW -->|/prod/*| DFH[dataflow-hub api x2]
  GW -->|/scale/*| LB[HAProxy\nleastconn / consistent hash\nactive health checks]
  LB --> API1[scale-api #1]
  LB --> API2[scale-api #2]
  LB --> API3[scale-api #3]
  API1 & API2 & API3 --> PGB[(PgBouncer per shard)]
  PGB --> S0P[(shard-0 primary)] -.streaming.-> S0R[(shard-0 replica)]
  PGB --> S1P[(shard-1 primary)] -.streaming.-> S1R[(shard-1 replica)]
  API1 & API2 & API3 --> CAT[(catalog db\nshard map, tenants, runs)]
  API1 & API2 & API3 --> RC[(redis-cache\nallkeys-lru)]
  API1 & API2 & API3 --> RS[(redis-state\nnoeviction: idempotency fast path,\nlocks, rate limits)]
  RELAY[outbox-relay] -->|poll outbox| S0P & S1P
  RELAY -->|produce| RP[(Redpanda)]
  RP --> WK[scale-worker\nledger, projections,\ncache invalidation, webhooks]
  WK --> S0P & S1P
  API1 -->|via toxiproxy| PSP[mock-psp\nfault modes]
  PSP -->|signed webhooks| LB
  REC[reconciler\ncron role] --> PSP & S0P & S1P
  LG[loadgen\nk6 runner] -->|load| EDGE
  subgraph obs[obs profile]
    OTEL[otel-collector] --> PROM[(Prometheus)] & JAE[(Jaeger)] & LOKI[(Loki)]
    GRAF[Grafana]
  end
```

## 3. Components

All scale-hub roles are the **same image** with a different command (`node dist/main.js <role>`). Shared code: config, logger (pino + OTel ids), shard router, outbox writer, idempotency, gateway-guard (copied from dataflow-hub, later a shared package).

| Component | Kind | Replicas | Responsibility |
|---|---|---|---|
| `scale-api` | role | 3 (scalable) | REST + SSE. Stateless. Idempotency, validation, shard routing, writes domain row + outbox row in one transaction. Never publishes to the broker directly. Readiness = DB + Redis + shard map loaded. |
| `scale-worker` | role | 2+ (one consumer group) | Consumes Redpanda topics: ledger posting, read-model projections, cache invalidation, webhook delivery, saga steps. Idempotent via `inbox` table. |
| `outbox-relay` | role | 1 per shard (leader-elected) | `SELECT … FROM outbox WHERE published_at IS NULL ORDER BY id LIMIT 500 FOR UPDATE SKIP LOCKED` → produce (acks=all, idempotent producer) → mark published. Exposes relay lag metric. |
| `reconciler` | role | 1 (leader lock) | Every N seconds: resolves payments stuck in `AUTHORIZING`/`UNKNOWN` by asking the PSP; verifies ledger invariants; partition maintenance (create next months, detach/archive old); expires idempotency keys. |
| `loadgen` | role/sidecar | 1 | Receives a load-test run from the API (via Redis/queue), runs k6 with the chosen scenario, streams progress to Redis pub/sub, writes summary to catalog. |
| `mock-psp` | separate tiny service | 1 | Payment-provider simulator: `/authorize`, `/capture`, `/refund`, `/payments/:ref` status, honours its own idempotency key, sends HMAC-signed webhooks. Fault modes switchable at runtime (see scenarios). |
| `haproxy` | infra | 1 | Internal L7 LB for scale-api: `leastconn` default, `hash-type consistent` on `X-Account-Id` for cache affinity scenario, active health checks on `/health/ready`, `slowstart`, stats + Prometheus endpoint. |
| `edge` (nginx) | infra | 1 | Replaces the prod frontend nginx as the single entrypoint: TLS (mkcert), static SPA, routing, `limit_req`/`limit_conn` per IP, `proxy_cache` CDN for `/cdn/*`, `X-Cache-Status` header, SSE-safe proxying. |
| `toxiproxy` | infra | 1 | Sits between scale-api↔mock-psp, scale-api↔shard primaries, worker↔Redpanda. Toxics (latency, timeout, reset_peer, bandwidth, slicer) are toggled from the UI through scale-api admin endpoints. |
| Postgres shards | infra | 2 primaries + 2 replicas (scale to 4) | Official `postgres:17` image, streaming replication bootstrapped by `pg_basebackup` init script. |
| `catalog` Postgres | infra | 1 | Global, small: `shard_map`, `tenants`, `accounts_directory` (optional), `load_test_runs`, `scenario_runs`. |
| PgBouncer | infra | 1 per primary | Transaction pooling; protects Postgres from thousands of connections during load tests. |
| Redis ×2 | infra | 1 each | `redis-state` (noeviction, AOF): idempotency locks, rate limits, leader locks, pub/sub. `redis-cache` (allkeys-lru, no persistence): cache-aside. |
| Redpanda | infra | 1 (dev mode) | Topics below. Redpanda Console for inspection. |
| MinIO | infra | 1 | Buckets: `dfh-uploads`, `dfh-processed`, `receipts`, `public-assets`, `archive`. |

## 4. Domain model (per shard)

Money is `bigint` minor units. IDs are UUIDv7. Every sharded table carries `shard_id smallint NOT NULL` to make shard moves a filtered copy.

```sql
accounts(account_id uuid PK, shard_id, owner_user_id, currency char(3),
         balance_minor bigint NOT NULL DEFAULT 0, hold_minor bigint NOT NULL DEFAULT 0,
         version int NOT NULL DEFAULT 0, created_at, updated_at,
         CHECK (balance_minor - hold_minor >= 0))

payments(payment_id uuid PK, shard_id, account_id FK, amount_minor bigint CHECK (>0), currency,
         status text NOT NULL,   -- CREATED|AUTHORIZING|AUTHORIZED|CAPTURING|CAPTURED|FAILED|UNKNOWN|REFUNDED|VOIDED
         psp_ref text, psp_idempotency_key uuid NOT NULL UNIQUE,
         failure_code text, attempt int, version int, created_at, updated_at)

payment_events(event_id uuid, payment_id, shard_id, from_status, to_status, reason, created_at)
         PARTITION BY RANGE (created_at)            -- monthly partitions

ledger_entries(entry_id uuid, txn_id uuid, shard_id, account_id, direction char(1) CHECK (D|C),
         amount_minor bigint CHECK (>0), created_at,
         UNIQUE (txn_id, account_id, direction, created_at))   -- partition key in unique
         PARTITION BY RANGE (created_at)            -- monthly partitions; double-entry: per txn ΣD = ΣC

idempotency_keys(scope text, key text, request_hash bytea, status text,  -- IN_PROGRESS|COMPLETED
         response_code int, response_body jsonb, locked_until timestamptz, expires_at,
         PRIMARY KEY (scope, key))                  -- scope = account_id or user_id

outbox(id bigserial PK, aggregate_type, aggregate_id uuid, event_type, event_id uuid UNIQUE,
       payload jsonb, headers jsonb, created_at, published_at timestamptz NULL)
       -- partial index ON (id) WHERE published_at IS NULL

inbox(consumer text, event_id uuid, processed_at, PRIMARY KEY (consumer, event_id))

transfers(transfer_id uuid PK, from_account, to_account, amount_minor, status, saga_step, ...)  -- cross-shard saga state lives on the source shard
```

Catalog:
```sql
shard_map(logical_shard smallint PK /*0..63*/, physical_node text, state text /*ACTIVE|MIGRATING|READ_ONLY*/, version bigint)
tenants(tenant_id, name, plan, rate_limit_rps, burst, max_concurrent_jobs)
load_test_runs(run_id, scenario, params jsonb, status, started_at, finished_at, summary jsonb)
scenario_runs(run_id, scenario, faults jsonb, timeline jsonb, verdict, created_at)
```

## 5. Sharding

- **Shard key:** `account_id` (all of one account's payments, ledger entries, holds stay together → single-shard transactions for the common path).
- **Routing:** `logical = xxhash64(account_id) mod 64` → `shard_map[logical].physical_node` → pool for that node. The map is cached in every process with its `version`; refreshed on a Redis pub/sub `shardmap:changed` message and on any `WRONG_SHARD` error (a shard rejects writes for logical shards it doesn't own — checked by a `shard_id` CHECK/trigger against a local `owned_shards` table).
- **Why 64 logical shards over 2–4 nodes:** moving a logical shard is a bounded copy, not a full rehash. This is the Vitess/Instagram pattern.
- **Resharding (live move of logical shard L from node A to B):**
  1. `state=MIGRATING`: writes still go to A; a copier streams rows `WHERE shard_id=L` to B (snapshot + catch-up using `updated_at`/WAL position; logical replication with a row filter is the production-grade option, Postgres ≥15 supports `WHERE` in publications).
  2. `state=READ_ONLY` for L only (writes for L get 503 + Retry-After for a few hundred ms), final catch-up.
  3. Flip map to B, bump version, publish change; A drops L's rows after a grace period.
- **Cross-shard operations** (transfer between accounts on different shards) use a **saga**, never a distributed transaction in the normal path: hold on source (local tx + outbox) → credit on destination (consumer, idempotent) → settle source (consumer) ; compensation = release hold. A 2PC (`PREPARE TRANSACTION`) variant exists only as a comparison scenario to show blocking when the coordinator dies.
- **Hot shard detection:** per-logical-shard QPS/latency metrics; heatmap in the UI; mitigation scenarios = move logical shard to a quieter node, or split a hot account into sub-accounts (write sharding) with aggregation on read.

## 6. Partitioning (inside each shard)

- `ledger_entries`, `payment_events`, `outbox` (archive side) → `PARTITION BY RANGE (created_at)`, monthly.
- `reconciler` maintains partitions: creates the next 3 months ahead, detaches partitions older than retention, exports them to MinIO `archive/` (CSV/Parquet), then drops. (pg_partman would automate this but needs a custom image — start self-managed.)
- Partition pruning is demonstrated in the UI with `EXPLAIN (ANALYZE, BUFFERS)` for "last 24h of ledger for account X" vs an unpartitioned copy.
- Optional `idempotency_keys` `PARTITION BY HASH (scope)` example to contrast hash vs range partitioning.

## 7. Replication, consistency and CAP

- Each shard: 1 primary + 1 streaming replica. Default **asynchronous**; a scenario toggles `synchronous_standby_names` at runtime.
- **Read policy per endpoint:**
  - `strong` — primary (payment status right after create, balances used for decisions).
  - `eventual` — replica (history lists, dashboards).
  - `read-your-writes` — API returns `X-Consistency-Token: <shard>:<lsn>` after writes; a replica read with that token waits until `pg_last_wal_replay_lsn() >= lsn` (bounded wait, e.g. 200 ms) else falls back to primary.
- **CAP/PACELC in practice:**
  - Partition replica from primary (toxiproxy/`docker network disconnect`): async mode keeps accepting writes (availability) but a failover would lose un-replicated commits; sync mode blocks writes (consistency) until the replica returns or sync is relaxed.
  - Else (no partition): measure the latency cost of sync replication (PACELC "E → L vs C").
  - Cache is AP: served stale within TTL; invalidation via events gives a measurable staleness window.
  - Redpanda `acks=all` vs `acks=1` producer comparison for durability vs latency.
- Failover itself (promoting a replica) is a manual scenario (`pg_ctl promote` via admin endpoint) — automatic HA (Patroni) is out of scope for now.

## 8. Messaging (Redpanda) and the outbox

Topics (partition key = `account_id` unless noted, so per-account ordering holds):

| Topic | Partitions | Producers | Consumers |
|---|---|---|---|
| `payments.v1` | 12 | outbox-relay | ledger-poster, projections, cache-invalidator, webhook-dispatcher |
| `transfers.v1` | 12 | outbox-relay | saga steps |
| `ledger.v1` | 12 | outbox-relay | projections, invariant checker |
| `loadtest.ingest.v1` | 24 | scale-api (async ingest mode) | batch writer |
| `*.dlq` | 3 | consumers after N failed attempts | replay tool (UI) |

Rules:
- **Transactional outbox**: domain write + outbox insert in the same Postgres transaction. Relay publishes with the idempotent producer; consumers dedupe on `event_id` (inbox table) → effectively-once processing on top of at-least-once delivery.
- Consumer commits offsets **after** the DB transaction that records the inbox row commits.
- Retry with bounded attempts + exponential backoff with jitter; then DLQ with the original headers + error. DLQ replay re-produces to the main topic.
- Envelope: `{event_id, event_type, version, occurred_at, trace_parent, aggregate_id, payload}` — CloudEvents-style; schema versions are additive.
- BullMQ remains for job-style work (dataflow-hub CSV jobs, loadgen runs, scheduled maintenance).

## 9. Caching

- **Cache-aside** on `redis-cache` for account summaries and payment status reads: key `acct:{id}:summary:v{schemaVersion}`, TTL 60 s ± 20 % jitter.
- **Stampede protection:** single-flight per key (`SET lock:{key} NX PX 3000`; losers wait on short poll or serve stale), plus stale-while-revalidate (store `soft_expiry` inside the value; serve stale and refresh in background).
- **Negative caching** for not-found ids (short TTL) to stop enumeration storms hitting the DB.
- **Invalidation:** event-driven (`cache-invalidator` consumer deletes keys on `payments.v1` events) + TTL as a safety net. Measure staleness window in metrics.
- **L1 in-process LRU** (very short TTL, e.g. 1 s) for the shard map and tenant config only.
- **HTTP layer:** `ETag` + `Cache-Control` on GETs; CDN caching only for public/immutable content.

## 10. Rate limiting and overload protection (layered)

| Layer | Mechanism | Key | Response |
|---|---|---|---|
| Edge nginx | `limit_req zone=perip rate=50r/s burst=100 nodelay`, `limit_conn` | client IP | 429 |
| Gateway (backend) | Redis Lua **token bucket** (atomic), per user and per tenant, limits from `tenants` | user id / tenant id | 429 + `RateLimit-Limit/Remaining/Reset` + exact `Retry-After` |
| scale-api | **Bulkheads**: separate concurrency limits per dependency (PSP calls max N in flight, DB pool per shard); **load shedding** when event-loop lag > 100 ms or in-flight > threshold → 503 + Retry-After; priority classes (payments > reads > analytics) | route class | 503 |
| scale-api → PSP | **Circuit breaker** (closed/open/half-open) + timeout + retry budget (max 10 % extra load from retries) + jittered backoff | dependency | fast-fail, payment → `UNKNOWN` path |
| Consumers | Bounded concurrency, pause partition when downstream unhealthy | partition | lag grows, recovers |

## 11. Load balancing

- Edge nginx → gateway → HAProxy → scale-api replicas (compose `deploy.replicas: 3`; HAProxy discovers via Docker DNS `server-template api 1-10 scale-api:3000 resolvers docker check`).
- Algorithms demonstrable at runtime through the HAProxy runtime API: `roundrobin`, `leastconn`, `source`, consistent hash on header.
- Health: `/health/live` (process ok) vs `/health/ready` (deps ok, shard map loaded, not draining).
- **Graceful shutdown** on SIGTERM: readiness → false, HAProxy drains, finish in-flight (≤ 25 s), close pools, exit. Compose `stop_grace_period: 30s`. A scenario does a rolling restart during a load test and asserts zero 5xx.

## 12. Files, CDN and sharing

- **Upload:** browser asks scale-api (or dataflow-hub) for a presigned **multipart** upload → uploads parts directly to MinIO (resumable; parts retried individually) → completes → API records the object and enqueues processing. API never proxies file bytes.
- **Download / share:** presigned GET URLs with expiry (e.g. 15 min) and `response-content-disposition`; "share link" = short token in Postgres mapped to object + expiry + max downloads, redeemed through the API which issues a fresh presigned URL.
- **CDN:** `edge` nginx `proxy_cache` in front of the `public-assets` bucket at `/cdn/*`: cache key = URI, `proxy_cache_valid 200 10m`, `proxy_cache_lock on` (CDN-level stampede protection), `proxy_cache_use_stale updating error timeout`, `X-Cache-Status` header shown in the UI. Content-hashed filenames + `Cache-Control: public, max-age=31536000, immutable`.
- dataflow-hub moves to the same object store (fixes audit A14); 1M-row CSVs are streamed from MinIO → `COPY` into a staging table → set-based validation/dedup SQL → results streamed back to MinIO.

## 13. Security between services

- Gateway → internal services: HMAC over method, path+query, body digest, timestamp, request id; nonce store in `redis-state` (audit A21). mTLS is the next step (skip for now).
- mock-psp webhooks: HMAC signature + timestamp; webhook endpoint is idempotent on PSP event id.
- Admin/chaos endpoints require role `admin` and are disabled unless `CHAOS_ENABLED=true`.
- Secrets via env files / Docker secrets, never in compose YAML.

## 14. Observability

- **Traces:** OpenTelemetry SDK in every Node service, W3C `traceparent` propagated through HTTP and Redpanda headers → otel-collector → Jaeger. A payment's whole life (API → outbox → relay → consumer → PSP) is one trace.
- **Metrics:** `prom-client` → Prometheus. Key series: RED per route, event-loop lag, pool utilisation per shard, PgBouncer waits, replica lag bytes/seconds, outbox backlog/age, consumer lag per group/partition, cache hit ratio, circuit-breaker state, rate-limit rejections, HAProxy per-backend sessions.
- **Logs:** pino JSON with `trace_id`, `span_id`, `request_id`, `tenant_id` → Loki.
- **Grafana dashboards** are provisioned from files; the Angular UI shows the important ones natively (via scale-api SSE) so the app is self-contained, with "open in Grafana" links for depth.

## 15. Capacity expectations (be honest in the UI)

On a typical 8-core / 16 GB laptop with the `scale` profile: a few thousand write RPS end-to-end (sync path), 10k+ RPS accepted on the async ingest path (bounded by Redpanda and the batch writer), cache-hit reads well above that. **1M requests therefore take minutes, not seconds.** The value is in watching saturation, backpressure, shedding and recovery — the UI should display "laptop capacity" next to results.

## 16. Repository layout (proposed)

```
scale-hub/
  src/
    main.ts                 # role switch: api | worker | outbox-relay | reconciler | loadgen
    config/ logger/ otel/
    platform/               # shard-router, db pools, outbox, inbox, idempotency, cache, rate-limit, circuit-breaker, leader-lock
    domains/
      payments/             # routes, service, state machine, psp client
      ledger/
      transfers/            # saga
      files/
      loadtests/
      chaos/                # toxiproxy + fault switches
    roles/                  # api.ts worker.ts relay.ts reconciler.ts loadgen.ts
  migrations/
    catalog/  shard/
  k6/                       # scenario scripts
  test/                     # unit, integration (testcontainers), invariants
mock-psp/
infra/
  nginx-edge/ haproxy/ postgres/ (replication init) redpanda/ prometheus/ grafana/ toxiproxy/
```
