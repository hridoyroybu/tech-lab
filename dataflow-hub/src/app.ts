import 'express-async-errors';
import express from 'express';
import { logger } from './lib/logger';
import { requestIdMiddleware } from './middleware/request-id';
import { gatewayGuard } from './middleware/gateway-guard';
import { requestContext } from './middleware/request-context';
import { errorHandler } from './middleware/error-handler';
import { healthRouter } from './routes/health.routes';
import { jobsRouter } from './routes/jobs.routes';

/**
 * The Express application, without starting a server — `index.ts` boots it,
 * tests import it directly.
 */
export const app = express();
app.disable('x-powered-by');

// ── Request ID — first middleware, sets correlation ID for all logs ──
app.use(requestIdMiddleware);

// ── Request logging — log every incoming request ──
app.use((req, res, next) => {
  const start = Date.now();
  res.on('finish', () => {
    logger.info(`${req.method} ${req.path} ${res.statusCode}`, {
      requestId: res.locals.requestId,
      method: req.method,
      path: req.path,
      statusCode: res.statusCode,
      durationMs: Date.now() - start,
      userId: res.locals.user?.userId,
    });
  });
  next();
});

// ── Health check — mounted BEFORE gateway guard (Docker probes need it) ──
app.use('/health', healthRouter);

// ── Body parsing ──
app.use(express.json({ limit: '100kb' }));

// ── Gateway guard — all routes below require valid HMAC from Server 1 ──
app.use(gatewayGuard);

// ── User context — extract identity from internal headers ──
app.use(requestContext);

// ── Guarded routes ──
app.use('/jobs', jobsRouter);

// Echo endpoint to verify gateway integration end to end
app.get('/echo', (_req, res) => {
  const { user } = res.locals;
  res.json({
    message: 'DataFlowHub Server 2 is alive — request authenticated via gateway',
    user: { userId: user.userId, email: user.email, role: user.role },
    requestId: user.requestId,
  });
});

// ── Global error handler — must be registered last ──
app.use(errorHandler);
