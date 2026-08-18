# ── Stage 1: Build Angular app ───────────────────────────────
FROM node:20-alpine AS builder
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npx ng build --configuration production

# ── Stage 2: Serve with nginx ─────────────────────────────────
FROM nginx:1.27-alpine AS production

# Non-root user setup
RUN addgroup -S appgroup && adduser -S appuser -G appgroup

# Copy compiled Angular output (Angular 17 application builder → /browser subfolder)
COPY --from=builder /app/dist/tech-lab-frontend/browser /usr/share/nginx/html

# Copy nginx config
COPY nginx/nginx.conf /etc/nginx/conf.d/default.conf

# Fix ownership so non-root user can run nginx
RUN chown -R appuser:appgroup \
        /usr/share/nginx/html \
        /var/cache/nginx \
        /var/log/nginx \
        /etc/nginx/conf.d \
    && touch /var/run/nginx.pid \
    && chown appuser:appgroup /var/run/nginx.pid

USER appuser
EXPOSE 80

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD wget -qO- http://localhost/ || exit 1
