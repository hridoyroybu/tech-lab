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
import { verifyToken } from './auth/middleware';
import { corsDemoRouter } from './routes/cors-demo.routes';
import { sseRouter } from './routes/sse.routes';
import { metricsRouter } from './routes/metrics.routes';
import { prodProxyRouter } from './routes/prod-proxy.routes';
import { prodRateLimit } from './middleware/prod-rate-limit';
import { metricsMiddleware } from './middleware/metrics.middleware';
import { registerPostHandlers } from './sockets/posts.socket';
import { getRedisSubscriber } from './lib/redis';
import { PUBSUB_CHANNEL } from './routes/redis.routes';
import { startUpstreams } from './lib/upstream-servers';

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
};

app.use(cors(corsOptions));
app.use(express.json());

app.use('/health', healthRouter);
app.use('/auth', authRouter);
app.use('/api', apiRouter);

// ── Proxied DataFlowHub routes ──
// verifyToken runs first, ensuring req.user is set.
// prodRateLimit limits to 100 requests / 60 seconds per user.
app.use('/prod', verifyToken, prodRateLimit(100, 60), prodProxyRouter);

app.use('/graphql', graphqlAuth, graphqlHandler);

app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error(err);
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
  if (err) console.warn('[Redis sub] subscribe error:', err.message);
  else console.log(`[Redis sub] subscribed to channel: ${PUBSUB_CHANNEL}`);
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
  console.log(`Tech Lab backend running on http://localhost:${config.PORT}`);
});
