# Docker Topology (target)

> **Laptop envelope (ADR-007) overrides the numbers below.** Use 1 replica per role by default (HAProxy scenario: 2), 2 shard primaries, replicas only while the CAP scenario runs, and treat `obs` as optional. Target ≈ 2.5 GB for `core`, ≈ 6 GB for everything. Every service: memory limit, `restart: on-failure:3` or none, ports on `127.0.0.1`.
>
> **Windows dev note:** file-change events from a Windows folder do not reach Linux containers, so dev services run `ts-node-dev --poll --interval 1000` (project files only, < 0.5 % CPU idle). Any new Node dev service needs the same; Angular's `ng serve` runs on the host and is unaffected.
>
> **Measured footprint (2026-12-11):** dev stack ≈ 270 MB RAM idle (backend ~100 MB, dataflow-hub API/worker ~60 MB each, Postgres ~40 MB, Redis ~10 MB); tech-lab images ≈ 850 MB on disk.
>
> **Current state (2026-12-11 fix pass):** still two files (`docker-compose.yml` dev, `docker-compose.prod.yml` local-prod), not yet unified into profiles. Both now have memory caps, one Redis with `noeviction`, Postgres creds from `${POSTGRES_*:-default}`, 127.0.0.1-only ports (dev), and `restart: on-failure:3` (prod file) so nothing auto-starts with Docker Desktop.

Everything runs with Docker Compose. One `compose.yaml` at the root with **profiles**, plus `compose.override.yaml` for dev (bind mounts, hot reload, published DB ports). Replaces today's `docker-compose.yml` / `docker-compose.prod.yml` split, which has drifted (audit A1–A7).

## Profiles

| Profile | Services | Approx RAM |
|---|---|---|
| `core` | `edge` (nginx: SPA + routing + CDN cache), `backend`, `dfh-api` ×2, `dfh-worker`, `postgres-main`, `redis-queue`, `redis-cache`, `minio`, `migrate-dfh` (one-shot), `minio-init` (one-shot bucket setup) | ~2.5 GB |
| `scale` | `scale-api` ×3, `scale-worker` ×2, `outbox-relay` ×2 (one per shard), `reconciler`, `mock-psp`, `haproxy`, `toxiproxy`, `pg-catalog`, `pg-shard-0`, `pg-shard-0-replica`, `pg-shard-1`, `pg-shard-1-replica`, `pgbouncer-0`, `pgbouncer-1`, `redpanda`, `redpanda-console`, `migrate-scale` (one-shot), `redpanda-init` (one-shot topic creation) | ~6 GB |
| `obs` | `otel-collector`, `prometheus`, `grafana`, `jaeger`, `loki`, `promtail` (or Docker loki driver), exporters (`postgres-exporter` per primary, `redis-exporter`) | ~2 GB |
| `load` | `loadgen` (Node controller + k6 binary), CPU-limited | ~1 GB + 2 CPUs |
| `auth-local` (later) | `keycloak` as offline Cognito replacement | ~0.7 GB |

`docker compose --profile core up` is the everyday stack. `--profile core --profile scale --profile obs` is the full lab (Docker Desktop should get **≥ 12 GB RAM, ≥ 6 CPUs**). Scale shard count up by adding `pg-shard-2/3` services and rows in `shard_map`.

## Networks (segmentation)

| Network | Members | Note |
|---|---|---|
| `edge` | edge, backend | only `edge` publishes ports (80/443) |
| `app` | backend, dfh-*, scale-*, haproxy, mock-psp, toxiproxy, loadgen | service-to-service |
| `data` (`internal: true`) | databases, pgbouncers, redis, redpanda, minio, + the app services that need them | no internet egress, not reachable from edge |
| `obs` | collectors and UIs | Grafana/Jaeger/Redpanda Console/MinIO console published on localhost only in dev |

## Conventions

- **One-shot init containers** (`migrate-*`, `minio-init`, `redpanda-init`) with `restart: "no"`; dependants use `depends_on: { migrate-dfh: { condition: service_completed_successfully } }`.
- **Healthchecks for everything** using tools present in the image (no `wget` on Debian slim; use `node -e fetch(...)`, `pg_isready`, `redis-cli ping`, `rpk cluster health`, `mc ready local`).
- `/health/live` for container healthchecks; `/health/ready` for HAProxy checks.
- `stop_grace_period: 30s` on API roles; services handle SIGTERM (drain).
- `deploy.resources.limits` on every service so load tests show real saturation instead of freezing the laptop.
- `restart: unless-stopped` for long-running services.
- Images pinned to explicit versions (no `latest`); Node 22 LTS base (`node:22-bookworm-slim` for native deps, `node:22-alpine` otherwise), non-root user, multi-stage with separate `prod-deps`.
- Secrets: `.env.example` per service committed; real `.env` git-ignored; DB passwords via Docker secrets (`POSTGRES_PASSWORD_FILE`).
- Redis: `redis-queue` → `--maxmemory-policy noeviction --appendonly yes`; `redis-cache` → `--maxmemory 256mb --maxmemory-policy allkeys-lru --save ""`.
- Postgres replicas: official `postgres:17` image; replica entrypoint runs `pg_basebackup -R` from the primary on first start (script in `infra/postgres/`). Primary config: `wal_level=replica` (or `logical` for resharding via logical replication), `max_wal_senders`, replication user, `pg_hba` entry.
- PgBouncer: `pool_mode=transaction`; app uses no session-level features (no `SET` outside tx, no advisory session locks through PgBouncer — leader locks go to Redis or a direct connection).
- Redpanda: `redpanda start --mode dev-container --smp 1 --memory 1G`.
- Object storage: MinIO is the default S3-compatible store. Its community distribution policy changed during 2025 — before building, confirm a maintained image tag is available; fallbacks with the same S3 API: SeaweedFS, Garage, or LocalStack S3. Code only depends on the AWS S3 SDK, so swapping is config-only.

## Ports (dev, localhost only)

| Port | Service |
|---|---|
| 80/443 | edge |
| 4200 | Angular dev server (outside Docker, optional) |
| 3000 | backend (dev only) |
| 8404 | HAProxy stats |
| 8080 | Redpanda Console |
| 9001 | MinIO console |
| 3001 | Grafana (move the LB demo upstreams off 3001–3003 or keep them internal) |
| 16686 | Jaeger UI |
| 8474 | Toxiproxy API (internal; UI goes through scale-api) |

## Profile `inventory` (added 2026-12-15)

inventory-catalog, inventory-shard-0/1, inventory-shard-0/1-copy, inventory-cache, inventory-migrate (one-shot), inventory-hub ×2, inventory-worker, inventory-lb. About 600 MB RAM. All ports on 127.0.0.1, nothing restarts by itself. Volumes `tech-lab_inventory_*`.
