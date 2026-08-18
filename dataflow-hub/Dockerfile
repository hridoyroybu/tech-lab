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
COPY package.json package-lock.json* ./
RUN npm install --omit=dev
COPY --from=build /app/dist ./dist
COPY --from=build /app/src/db/migrations ./dist/db/migrations
RUN mkdir -p uploads processed
EXPOSE 3100
CMD ["npm", "start"]
