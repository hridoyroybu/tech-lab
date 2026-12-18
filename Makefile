.PHONY: dev prod down logs logs-prod ps clean test smoke scale-up scale-drill scale-load scale-down help scale-files-up scale-files-down ci-local inventory-up inventory-down inventory-drill test-inventory e2e-inventory

## ── Development ─────────────────────────────────────────────
## Start backend + dataflow-hub (api + worker) + redis + postgres with hot-reload.
## Run `cd frontend && ng serve` separately for the Angular dev server.
dev:
	docker compose up --build

## ── Production ───────────────────────────────────────────────
## Build and start the full stack (frontend + backend + dataflow-hub + redis + postgres) in detached mode.
prod:
	docker compose -f docker-compose.prod.yml up --build -d
	@echo ""
	@echo "  Tech Lab is running at http://localhost:8080"
	@echo "  Run 'make logs' to follow output, or 'make down' to stop."

## ── Stop ─────────────────────────────────────────────────────
down:
	docker compose --profile scale down
	docker compose -f docker-compose.prod.yml down

## ── Logs ─────────────────────────────────────────────────────
logs:
	docker compose logs -f

logs-prod:
	docker compose -f docker-compose.prod.yml logs -f

## ── Status ───────────────────────────────────────────────────
ps:
	docker compose -f docker-compose.prod.yml ps

## ── Tests ────────────────────────────────────────────────────
## Unit tests for backend + dataflow-hub (no Docker needed; the Redis
## rate-limit test runs only when `make dev` is up, otherwise it skips).
test:
	cd backend && npm test
	cd dataflow-hub && npm test
	cd scale-hub && npm test

## Same jobs as GitHub CI, on this machine (databases in Docker).
## See docs/INVENTORY-HUB.md
ci-local:
	node scripts/ci/ci.mjs

## Inventory Hub: start, stop (keeps the data), and the turn-things-off drill
INVENTORY = inventory-lb inventory-hub inventory-worker inventory-cache inventory-shard-0-copy inventory-shard-1-copy inventory-shard-0 inventory-shard-1 inventory-catalog
inventory-up:
	docker compose --profile inventory up -d --build --wait inventory-hub inventory-worker inventory-lb
inventory-down:
	docker compose --profile inventory stop $(INVENTORY)
inventory-drill:
	cd inventory-hub && npm run drill

## Inventory Hub: unit + integration + API functional + UI functional (fake backend)
test-inventory:
	node scripts/ci/ci.mjs inventory-hub inventory-ui

## Inventory Hub end-to-end with your real login
e2e-inventory:
	node scripts/ci/ci.mjs inventory-e2e

## End-to-end check of DataFlowHub against the running dev stack
## (upload → worker → download, idempotency, gateway guard, delete).
## Runs inside the container so the gateway secret never leaves it.
smoke:
	docker compose exec -T dataflow-hub node - < dataflow-hub/scripts/smoke-e2e.js

## ── scale-hub (profile "scale") ─────────────────────────────
## Only the scale services: 2 Postgres shards, mock-psp, api, reconciler, Redpanda, events (~700 MB).
scale-up:
	docker compose --profile scale up -d --build scale-lb scale-reconciler scale-events

## End-to-end drill: idempotency, PSP faults, API crash, WRONG_SHARD, invariants.
## Runs from the reconciler container so it survives the API crash step.
scale-drill:
	docker compose exec -T -e DRILL_API_URL=http://scale-lb:3200 scale-events node - < scale-hub/scripts/drill.js

## k6 load test against scale-lb (RATE, DURATION, PSP_MODE … see scale-hub/loadtest/payments.js)
scale-load:
	docker compose --profile loadtest run --rm k6 run payments.js

## Files lab: S3-compatible object store + CDN cache (adds ~0.3 GB RAM)
scale-files-up:
	docker compose --profile scale --profile files up -d objectstore scale-cdn

scale-files-down:
	docker compose --profile files stop objectstore scale-cdn

scale-down:
	docker compose --profile scale stop scale-lb scale-events scale-reconciler scale-hub redpanda mock-psp toxiproxy scale-cache pg-shard-0-replica pg-shard-0 pg-shard-1

## ── Clean (removes volumes + local images) ───────────────────
clean:
	docker compose down -v --rmi local
	docker compose -f docker-compose.prod.yml down -v --rmi local

## ── Help ─────────────────────────────────────────────────────
help:
	@echo ""
	@echo "  make dev        Start backend services (hot-reload)"
	@echo "  make prod       Build + start all services in production mode"
	@echo "  make down       Stop all running services"
	@echo "  make logs       Follow dev logs"
	@echo "  make logs-prod  Follow prod logs"
	@echo "  make test       Unit tests (backend + dataflow-hub)"
	@echo "  make ci-local   Same jobs as GitHub CI, locally (add E2E: node scripts/ci/ci.mjs --e2e)"
	@echo "  make inventory-up / inventory-down  Start / stop Inventory Hub"
	@echo "  make inventory-drill  Turn shards, an API copy and the cache off and check the rest"
	@echo "  make test-inventory  Inventory Hub: unit, integration, API + UI functional"
	@echo "  make e2e-inventory  Inventory Hub end-to-end with your real login"
	@echo "  make smoke      End-to-end check against the running dev stack"
	@echo "  make scale-up   Start scale-hub (shards, mock PSP, api, reconciler, Redpanda, events)"
	@echo "  make scale-drill  Payments/sharding drill against scale-hub"
	@echo "  make scale-load  k6 load test (100 req/s, 30 s)"
	@echo "  make scale-down Stop scale-hub services"
	@echo "  make scale-files-up    Files lab: object store + CDN (needs scale-up)"
	@echo "  make scale-files-down  Stop the files lab"
	@echo "  make ps         Show prod service status"
	@echo "  make clean      Remove containers, volumes, and local images"
	@echo ""
