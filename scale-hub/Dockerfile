# scale-hub — one image, role chosen by the command (api | reconciler | migrate).

FROM node:20-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Development: source is bind-mounted; compose overrides the command with
# ts-node-dev --poll (Windows bind mounts don't deliver file events).
FROM base AS development
USER node
CMD ["./node_modules/.bin/ts-node-dev", "--transpile-only", "src/main.ts", "api"]

FROM base AS build
RUN npm run build && npm prune --omit=dev

FROM node:20-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node migrations ./migrations
COPY --chown=node:node package.json ./
USER node
EXPOSE 3200
HEALTHCHECK --interval=10s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -qO- http://127.0.0.1:3200/health/ready || exit 1
CMD ["node", "dist/main.js", "api"]
