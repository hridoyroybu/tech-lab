# inventory-hub: one image. The ROLE variable decides what it does: api | worker | migrate.

FROM node:22-alpine AS base
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .

# Development: the source folder is mounted and changes restart the program.
FROM base AS development
USER node
CMD ["./node_modules/.bin/ts-node-dev", "--transpile-only", "--poll", "--interval", "1000", "src/main.ts"]

FROM base AS build
RUN npm run build && npm prune --omit=dev

FROM node:22-alpine AS production
WORKDIR /app
ENV NODE_ENV=production
COPY --from=build --chown=node:node /app/node_modules ./node_modules
COPY --from=build --chown=node:node /app/dist ./dist
COPY --chown=node:node package.json ./
USER node
EXPOSE 3400
CMD ["node", "dist/main.js"]
