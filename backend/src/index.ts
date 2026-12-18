import 'express-async-errors';
import { registerAxiosLogger } from './http-logger';
import { config } from './config';

registerAxiosLogger();
import express, { Request, Response, NextFunction } from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import cors from 'cors';
import { authRouter } from './routes/auth.routes';
import { apiRouter } from './routes/api.routes';
import { graphqlHandler, graphqlAuth } from './routes/graphql.routes';
import healthRouter from './routes/health.routes';
import { attachVerifiedEmail, verifyToken } from './auth/middleware';
import { corsDemoRouter } from './routes/cors-demo.routes';
import { sseRouter } from './routes/sse.routes';
import { metricsRouter } from './routes/metrics.routes';
import { inventoryProxyRouter, prodProxyRouter, scaleProxyRouter } from './routes/prod-proxy.routes';
import { prodRateLimit } from './middleware/prod-rate-limit';
import { metricsMiddleware } from './middleware/metrics.middleware';
import { registerPostHandlers } from './sockets/posts.socket';
import { getRedisSubscriber } from './lib/redis';
import { PUBSUB_CHANNEL } from './routes/redis.routes';
import { startUpstreams } from './lib/upstream-servers';
import { logger } from './lib/logger';

const app = express();

// ── Metrics middleware — registered first so every request is captured ──
app.use(metricsMiddleware);

// ── CORS demo routes — registered BEFORE global cors() so they manage their own headers ──
app.use('/cors-demo', corsDemoRouter);

// ── SSE routes — registered BEFORE verifyToken; EventSource cannot send custom headers ──
app.use('/sse', sseRouter);

// ── Metrics routes — registered BEFORE verifyToken; no auth needed ──
app.use('/metrics', metricsRouter);

const corsOptions = {
  origin: config.FRONTEND_URL,
  credentials: true,
  // Response headers the SPA reads cross-origin in dev (4200 → 3000):
  // download filename, request correlation id, rate-limit feedback.
  exposedHeaders: [
    'Content-Disposition',
    'x-request-id',
    'Retry-After',
    'RateLimit-Limit',
    'RateLimit-Remaining',
    'RateLimit-Reset',
    'Idempotent-Replayed',
    'X-Served-By',
    // scale-hub labs: read-your-writes token and where a read was served from
    'X-Commit-LSN',
    'X-Read-From',
    'X-Read-Reason',
    'X-Replica-LSN',
    'X-Cache',
  ],
};

app.use(cors(corsOptions));

// ── Proxied DataFlowHub routes ──
// Mounted BEFORE express.json(): the proxy pipes the raw request stream to
// DataFlowHub, so no body parser may consume it first (a JSON body would be
// read here and the upstream request would wait forever for it).
// verifyToken runs first, ensuring req.user is set.
// prodRateLimit limits to 100 requests / 60 seconds per user.
app.use('/prod', verifyToken, prodRateLimit(100, 60), prodProxyRouter);
// scale-hub lab (payments sandbox): 300 requests / 60 s per user, own bucket.
app.use('/scale', verifyToken, prodRateLimit(300, 60, { name: 'scale' }), scaleProxyRouter);
// inventory-hub: needs the user's email to know who is an inventory admin.
app.use('/inventory', verifyToken, attachVerifiedEmail, prodRateLimit(300, 60, { name: 'inventory' }), inventoryProxyRouter);

app.use(express.json());

app.use('/health', healthRouter);
app.use('/auth', authRouter);
app.use('/api', apiRouter);

app.use('/graphql', graphqlAuth, graphqlHandler);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  logger.error('Unhandled error', err);
  res.status(500).json({ error: 'Internal Server Error' });
});

const httpServer = createServer(app);

const io = new Server(httpServer, {
  cors: corsOptions,
});

registerPostHandlers(io);

// ── Redis Pub/Sub → Socket.io relay ───────────────────────────
// Forwards every message published to PUBSUB_CHANNEL out to all connected
// Socket.io clients, so the Redis demo page can show pub/sub in real time.
const redisSub = getRedisSubscriber();
redisSub.subscribe(PUBSUB_CHANNEL, (err) => {
  if (err) logger.warn('[Redis sub] subscribe error:', err.message);
  else logger.info(`[Redis sub] subscribed to channel: ${PUBSUB_CHANNEL}`);
});
redisSub.on('message', (_channel: string, raw: string) => {
  try {
    const payload = JSON.parse(raw);
    io.emit('redis:message', payload);
  } catch {
    io.emit('redis:message', { message: raw, sentAt: new Date().toISOString() });
  }
});

startUpstreams();

httpServer.listen(config.PORT, () => {
  logger.info(`Tech Lab backend running on http://localhost:${config.PORT}`);
});

// ── Graceful shutdown ──────────────────────────────────────────
// As PID 1 in a container, Node ignores SIGTERM unless it handles it, so
// `docker compose stop` would wait and then SIGKILL. Stop accepting new
// connections, give in-flight requests a moment, then cut long-lived ones
// (SSE, Socket.io) and exit. The gateway holds no work that needs draining.
const SHUTDOWN_GRACE_MS = 3000;
let shuttingDown = false;
function shutdown(signal: string): void {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info(`${signal} received — shutting down`);
  const forceExit = setTimeout(() => process.exit(0), SHUTDOWN_GRACE_MS + 2000);
  forceExit.unref();
  io.close();                       // disconnects sockets and closes httpServer
  httpServer.closeIdleConnections();
  setTimeout(() => httpServer.closeAllConnections(), SHUTDOWN_GRACE_MS).unref();
  httpServer.close(() => {
    Promise.allSettled([getRedisSubscriber().quit()]).finally(() => process.exit(0));
  });
}
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));
