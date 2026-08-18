.PHONY: dev prod down logs clean help

## ── Development ─────────────────────────────────────────────
## Start backend + redis in Docker with hot-reload.
## Run `cd frontend && ng serve` separately for the Angular dev server.
dev:
	docker compose up --build

## ── Production ───────────────────────────────────────────────
## Build and start all three services (frontend + backend + redis) in detached mode.
prod:
	docker compose -f docker-compose.prod.yml up --build -d
	@echo ""
	@echo "  Tech Lab is running at http://localhost"
	@echo "  Run 'make logs' to follow output, or 'make down' to stop."

## ── Stop ─────────────────────────────────────────────────────
down:
	docker compose down
	docker compose -f docker-compose.prod.yml down

## ── Logs ─────────────────────────────────────────────────────
logs:
	docker compose logs -f

logs-prod:
	docker compose -f docker-compose.prod.yml logs -f

## ── Status ───────────────────────────────────────────────────
ps:
	docker compose -f docker-compose.prod.yml ps

## ── Clean (removes volumes + local images) ───────────────────
clean:
	docker compose down -v --rmi local
	docker compose -f docker-compose.prod.yml down -v --rmi local

## ── Help ─────────────────────────────────────────────────────
help:
	@echo ""
	@echo "  make dev        Start backend + redis (hot-reload)"
	@echo "  make prod       Build + start all services in production mode"
	@echo "  make down       Stop all running services"
	@echo "  make logs       Follow dev logs"
	@echo "  make logs-prod  Follow prod logs"
	@echo "  make ps         Show prod service status"
	@echo "  make clean      Remove containers, volumes, and local images"
	@echo ""
