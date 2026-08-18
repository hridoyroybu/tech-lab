import 'express-async-errors';
import express from 'express';
import { config } from './config';
import { logger } from './lib/logger';
import { runMigrations } from './db/migrate';
import { requestIdMiddleware } from './middleware/request-id';
import { gatewayGuard } from './middleware/gateway-guard';
import { requestContext } from './middleware/request-context';
import { errorHandler } from './middleware/error-handler';
import { healthRouter } from './routes/health.routes';

const app = express();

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
      orgId: res.locals.user?.organizationId,
    });
  });
  next();
});

// ── Health check — mounted BEFORE gateway guard (Docker probes need it) ──
app.use('/health', healthRouter);

// ── Body parsing ──
app.use(express.json());

// ── Gateway guard — all routes below require valid HMAC from Server 1 ──
app.use(gatewayGuard);

// ── User context — extract identity from internal headers ──
app.use(requestContext);

import { jobsRouter } from './routes/jobs.routes';

// ── Guarded routes (Phase 2+) ──
app.use('/jobs', jobsRouter);
// Future: app.use('/dashboard', dashboardRouter);
// Future: app.use('/audit-logs', auditRouter);
// Future: app.use('/metrics', metricsRouter);

// Temporary: echo endpoint to verify gateway integration
app.get('/echo', (req, res) => {
  const { user } = res.locals;
  res.json({
    message: 'DataFlowHub Server 2 is alive — request authenticated via gateway',
    user: {
      userId: user.userId,
      email: user.email,
      role: user.role,
      organizationId: user.organizationId,
    },
    requestId: user.requestId,
  });
});

// ── Global error handler — must be registered last ──
app.use(errorHandler);

async function bootstrap() {
  await runMigrations();

  app.listen(config.PORT, () => {
    logger.info(`DataFlowHub server running on http://localhost:${config.PORT}`);
  });
}

bootstrap().catch((error) => {
  logger.error('DataFlowHub failed to start', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});

export { app };
