# Architecture Decision Records

Append new ADRs; never rewrite an accepted one — mark it **Superseded by ADR-n** instead.

---

## ADR-009 — PostgreSQL lab becomes its own service, inventory-hub
- **Date:** 2026-12-15 · **Status:** Accepted (user approved the plan)
- **Decision:** the fulfilment lab moved out of `backend` into `inventory-hub` (NestJS 11 + TypeORM, classes with one job). Compose profile `inventory`.
  - **Shard by region**, not by hash: ids start with the region (`DHK-ORD-1042`), most orders are filled inside one region, and it is easy to see. Accepted cost: shards are uneven, and "all regions" asks every shard.
  - Products and customers are in one shared **catalog** database; orders keep a copy of the customer name so search needs one database.
  - An order may take stock from any region, so allocation across shards is a **saga** (reserve → confirm, or give back) finished by the worker after a crash. No two-phase commit.
  - **CAP per feature:** stock changes refuse when a shard is down; lists and dashboard answer from the read copy or the last good result and say so.
  - One streaming **read copy** per shard; reads within 5 s of a user's own change go to the primary (`x-read-after-write`).
  - **Admins** = `INVENTORY_ADMIN_EMAILS`. The gateway takes the email from the verified ID token (`X-Id-Token`), never from the client.
- **Consequences:** ~600 MB RAM and ~1.5 GB disk with 100,000 orders. PostgreSQL 15 sorts with C collation here so JS and SQL sort alike when merging shards.
- **Revisit when:** one region outgrows its shard (then split by region + hash).

## ADR-001 — New `scale-hub` service; keep dataflow-hub for ingestion
- **Date:** 2026-12-11 · **Status:** Accepted (chosen by the user)
- **Context:** dataflow-hub is a focused CSV-ingestion service (API + BullMQ worker). The backend-heavy goals (payments under failure, sharding, CAP, load tests) are a different bounded context.
- **Decision:** Fix and upgrade dataflow-hub for bulk ingestion; build `scale-hub` as a modular monolith deployed as several roles from one image.
- **Alternatives:** grow dataflow-hub (mixes concerns, one blast radius); many fine-grained microservices (more realistic org-wise but multiplies boilerplate and RAM with little extra learning).
- **Consequences:** two internal services behind the same gateway pattern; shared platform code should become a workspace package once duplicated twice.
- **Revisit if:** a role needs a different language/runtime or independent release cadence → extract it.

## ADR-002 — Redpanda for event streaming; BullMQ for jobs
- **Date:** 2026-12-11 · **Status:** Accepted
- **Context:** need partition-ordered, replayable streams for outbox events, sagas, consumer lag and DLQ scenarios.
- **Decision:** Redpanda single node in Docker (Kafka API). Client: a maintained Kafka client for Node (prefer `@confluentinc/kafka-javascript`, which offers a KafkaJS-compatible API; KafkaJS itself has had little maintenance since 2023 — re-check at build time). BullMQ stays for job queues (CSV jobs, load runs, scheduled tasks).
- **Alternatives:** Apache Kafka KRaft (heavier), RabbitMQ (no log replay / partition ordering).
- **Revisit if:** we need Kafka-only features (Streams, Connect ecosystem) → switch broker, code unchanged.

## ADR-003 — Application-level sharding with logical shards
- **Date:** 2026-12-11 · **Status:** Accepted
- **Decision:** 64 logical shards (`xxhash64(account_id) mod 64`) mapped to physical Postgres primaries via a versioned `shard_map` in a catalog DB; every sharded row stores `shard_id`; cross-shard work via sagas.
- **Alternatives:** Citus (less code, less learning about routing/resharding).
- **Consequences:** router, map cache/invalidation, resharding tool, per-shard migrations are ours to build and test.

## ADR-004 — TypeScript/Node for all backend services
- **Date:** 2026-12-11 · **Status:** Accepted
- **Decision:** same toolchain as backend and dataflow-hub. Heavy load generation is delegated to k6 (Go binary) so Node is not the load-generator bottleneck.
- **Revisit if:** a CPU-bound role (e.g. batch writer) becomes the bottleneck → consider worker_threads first, then a Go role.

## ADR-005 — Transactional outbox + idempotent consumers as the only integration path
- **Date:** 2026-12-11 · **Status:** Accepted (architect default)
- **Decision:** no direct broker publishes from request handlers; relay with `FOR UPDATE SKIP LOCKED`; consumers dedupe with an inbox table and commit offsets after the DB commit.
- **Revisit if:** polling load becomes significant → Debezium CDC on the outbox table.

## ADR-006 — Split Redis by eviction semantics
- **Date:** 2026-12-11 · **Status:** Amended by ADR-007 for `core`
- **Decision:** `redis-queue/state` (noeviction, AOF) vs `redis-cache` (allkeys-lru, no persistence).
- **Reason:** BullMQ and locks must never be evicted; caches must be evictable.
- **Amendment:** in the `core` stack there is one Redis with `noeviction` (correct for queues; cache keys must carry TTLs). The split is only introduced inside the optional `scale` profile, and only if the cache scenario needs it.

## ADR-008 — scale-hub is built in slices; slice 1 trims the HLD
- **Date:** 2026-12-11 · **Status:** Accepted (architect, under ADR-007)
- **Decision:** build scale-hub in small runnable slices (see `progress.md`). Slice 1 deliberately trims the HLD:
  - catalog database lives inside the shard-0 Postgres container (separate DB), not its own container;
  - no replicas, PgBouncer, HAProxy, Redpanda, Redis or OTel yet; the outbox is written but not relayed;
  - shard hash = first 8 bytes of SHA-256 mod 64 (Node built-in) instead of xxhash64 — same distribution properties for this purpose, no native dependency;
  - runtime deps limited to `express` and `pg`; validation is hand-written.
  - only one `api` replica; the reconciler runs as a separate role of the same image with a Postgres advisory lock as its leader lock.
- **Reason:** each slice must run in well under 1 GB extra RAM and be understandable on its own. Every trimmed item is a later slice, not dropped.
- **Revisit when:** a slice needs the trimmed component (e.g. slice 2 adds Redpanda for the outbox relay).

## ADR-007 — Laptop-only, learning-scale operating envelope
- **Date:** 2026-12-11 · **Status:** Accepted (stated by the user)
- **Context:** tech-lab is a learning project. It runs only on the owner's laptop; the backend-heavy part may never be deployed. The laptop is also used for office work.
- **Decision — hard constraints for every future change:**
  1. Nothing runs unless the owner starts it: no `restart: always/unless-stopped` (use `on-failure:3` or none), no auto-start, no background schedulers outside containers.
  2. Every container has a memory cap. `core` stays ≲ 2.5 GB; the full lab (`core`+`scale`+`obs`) must fit in **≈ 6 GB**, not 12 GB. Defaults: 1 replica per role (2 only where the scenario is about load balancing), 2 shard primaries max, replicas only inside the CAP scenario, `obs` profile optional.
  3. Disk: bounded volumes (Postgres/Redpanda retention settings, upload size limits, load-test results summarised not stored raw). Never generate multi-GB fixtures; 1M-row CSVs are generated on the fly and deleted.
  4. Ports bind to `127.0.0.1` only.
  5. Prefer zero-dependency solutions (Node built-ins, existing packages) over new heavy tooling.
- **Consequences:** HLD stays as the design target, but Docker defaults in `docker-topology.md` are reduced; scenarios that need more hardware (true 1M-request runs) run for minutes at low RPS and say so in the UI.
- **Owner tip (outside the repo):** on Windows, Docker Desktop's WSL2 VM can keep RAM after containers stop. A `%UserProfile%\.wslconfig` with `[wsl2] memory=6GB` and `autoMemoryReclaim=gradual` (under `[experimental]` on most WSL versions), plus quitting Docker Desktop (or `wsl --shutdown`) after a session, returns the memory.
