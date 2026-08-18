# ── Stage 1: deps ────────────────────────────────────────────
# Install all deps, then copy prod-only deps aside for the final stage.
FROM node:20-bookworm-slim AS dev-deps
WORKDIR /app
COPY package*.json ./
RUN apt-get update && \
    apt-get install -y --no-install-recommends python3 make g++ && \
    rm -rf /var/lib/apt/lists/* && \
    npm ci

# ── Stage 2: builder ─────────────────────────────────────────
FROM dev-deps AS builder
COPY . .
RUN npm run build

# ── Stage 3: development (hot-reload) ────────────────────────
FROM node:20-bookworm-slim AS development
WORKDIR /app
COPY --from=dev-deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ── Stage 4: production (minimal image) ──────────────────────
FROM node:20-bookworm-slim AS production
WORKDIR /app

# Non-root user
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

COPY --from=builder /app/dist ./dist
COPY --from=dev-deps /app/node_modules ./node_modules
COPY package.json ./

USER appuser
EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

CMD ["node", "dist/index.js"]
