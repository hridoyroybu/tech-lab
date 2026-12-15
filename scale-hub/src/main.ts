import { logger } from './lib/logger';
import { closeCache } from './domains/cache/account-cache';
import { migrateAll } from './platform/migrate';
import { closePools } from './platform/db';

/**
 * One image, several roles (HLD §3):
 *   node dist/main.js api         — HTTP API (runs migrations first unless MIGRATE_ON_BOOT=false)
 *   node dist/main.js reconciler  — resolves stuck payments, checks invariants, maintains partitions
 *   node dist/main.js migrate     — apply migrations, seed shard map, then exit
 *   node dist/main.js relay       — outbox → Redpanda   (slice 2)
 *   node dist/main.js consumer    — Redpanda → payment_stats projection, inbox dedupe, DLQ
 *   node dist/main.js events      — relay + consumer in one process
 */
async function main() {
  const role = process.argv[2] ?? 'api';
  logger.setRole(role);

  switch (role) {
    case 'migrate':
      await migrateAll();
      await closePools();
      return;
    case 'api': {
      if (process.env['MIGRATE_ON_BOOT'] !== 'false') await migrateAll();
      const { runApi } = await import('./roles/api');
      return runApi();
    }
    case 'reconciler': {
      const { runReconciler } = await import('./roles/reconciler');
      return runReconciler();
    }
    case 'relay':
    case 'consumer':
    case 'events': {
      // `events` = relay + consumer in one process (saves ~120 MB on a laptop).
      const handles: Array<{ stop(): Promise<void> }> = [];
      if (role !== 'consumer') handles.push(await (await import('./roles/relay')).startRelay());
      if (role !== 'relay') handles.push(await (await import('./roles/consumer')).startConsumer());
      let stopping = false;
      const stop = async (signal: string) => {
        if (stopping) return;
        stopping = true;
        logger.info(`${signal} received — stopping`);
        setTimeout(() => process.exit(0), 10_000).unref();
        for (const h of handles.reverse()) await h.stop().catch((err: unknown) => logger.error('Stop failed', { error: (err as Error).message }));
        await closePools();
        await closeCache();
        process.exit(0);
      };
      process.once('SIGTERM', () => void stop('SIGTERM'));
      process.once('SIGINT', () => void stop('SIGINT'));
      return;
    }
    default:
      throw new Error(`Unknown role "${role}" (expected api | reconciler | relay | consumer | events | migrate)`);
  }
}

main().catch(err => {
  logger.error('Fatal startup error', { error: (err as Error).message, stack: (err as Error).stack });
  process.exit(1);
});
