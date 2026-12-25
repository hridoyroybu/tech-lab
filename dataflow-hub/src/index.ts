import { Server } from 'http';
import { app } from './app';
import { config } from './config';
import { logger } from './lib/logger';
import { markShuttingDown } from './lib/lifecycle';
import { runMigrations } from './db/migrate';
import { pool } from './db/pool';

/**
 * Graceful shutdown (SIGTERM from `docker stop` / compose, SIGINT from Ctrl+C):
 * 1. /health starts returning 503 so nothing new is routed here.
 * 2. server.close() stops accepting connections and waits for in-flight
 *    requests (e.g. a 50 MB upload) to finish.
 * 3. Close queue/Redis connections and the DB pool, then exit.
 * A timer forces exit if draining takes longer than SHUTDOWN_TIMEOUT_MS
 * (Docker sends SIGKILL after stop_grace_period anyway).
 */
function registerShutdown(server: Server): void {
  let started = false;

  const shutdown = (signal: string) => {
    if (started) return;
    started = true;
    markShuttingDown();
    logger.info(`${signal} received — draining connections`);

    const force = setTimeout(() => {
      logger.warn('Shutdown timeout reached — forcing exit');
      process.exit(1);
    }, config.SHUTDOWN_TIMEOUT_MS);
    force.unref();

    server.close(async (err) => {
      if (err) logger.error('Error while closing HTTP server', { error: err.message });
      try {
        const { closeQueue } = await import('./queue/queue');
        await closeQueue();
        const { closeRedisClients } = await import('./lib/redis');
        await closeRedisClients();
        await pool.end();
        logger.info('Shutdown complete');
        process.exit(0);
      } catch (closeErr) {
        logger.error('Error during shutdown', { error: String(closeErr) });
        process.exit(1);
      }
    });
    // Let idle keep-alive sockets go now instead of waiting for their timeout.
    server.closeIdleConnections();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

async function bootstrap() {
  if (config.MIGRATE_ON_BOOT) {
    await runMigrations();
  }

  const server = app.listen(config.PORT, () => {
    logger.info(`DataFlowHub server running on http://localhost:${config.PORT}`);
  });
  registerShutdown(server);
}

bootstrap().catch((error) => {
  logger.error('DataFlowHub failed to start', {
    error: error instanceof Error ? error.message : String(error),
  });
  process.exit(1);
});

export { app };
