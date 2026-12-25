# ── DataFlowHub Dockerfile ────────────────────────────────────
# Multi-stage build: development (hot-reload) and production.

# ── Stage 1: Base ──
FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm ci
COPY . .

# ── Stage 2: Development (hot-reload via ts-node-dev) ──
FROM base AS development
# Create file storage directories
RUN mkdir -p uploads processed
CMD ["npm", "run", "dev"]

# ── Stage 3: Build ──
FROM base AS build
RUN npm run build

# ── Stage 4: Production ──
FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/db/migrations ./dist/db/migrations
# Run as the unprivileged "node" user. The upload folders are created owned
# by it, and a fresh named volume copies that ownership on first mount.
RUN mkdir -p uploads processed && chown node:node uploads processed
USER node
EXPOSE 3100
# Run node directly (not via npm) so SIGTERM reaches the app and it can
# drain in-flight requests before exiting.
CMD ["node", "dist/index.js"]
