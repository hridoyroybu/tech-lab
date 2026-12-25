# ── Stage 1: deps ────────────────────────────────────────────
# Install all deps (build tools are needed for native modules such as
# better-sqlite3 when no prebuilt binary matches).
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

# ── Stage 3: prod-deps ───────────────────────────────────────
# Reuse the already-compiled native modules, then drop devDependencies
# (typescript, ts-node-dev, @types/*) so they never reach the runtime image.
FROM dev-deps AS prod-deps
RUN npm prune --omit=dev

# ── Stage 4: development (hot-reload) ────────────────────────
FROM node:20-bookworm-slim AS development
WORKDIR /app
COPY --from=dev-deps /app/node_modules ./node_modules
COPY . .
EXPOSE 3000
CMD ["npm", "run", "dev"]

# ── Stage 5: production (minimal image) ──────────────────────
FROM node:20-bookworm-slim AS production
WORKDIR /app
ENV NODE_ENV=production

COPY --from=prod-deps --chown=node:node /app/node_modules ./node_modules
COPY --from=builder --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./

# The official Node image already ships an unprivileged `node` user.
# (Debian has no BusyBox `addgroup -S` / `adduser -S`.)
USER node
EXPOSE 3000

# bookworm-slim has no wget/curl — use Node's built-in fetch instead.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "dist/index.js"]
