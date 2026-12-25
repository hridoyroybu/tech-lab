import { Client } from 'pg';
import { Producer } from 'kafkajs';
import { config } from '../config';
import { logger } from '../lib/logger';
import { nodeCount, nodePool, withTx } from '../platform/db';
import { ensureTopics, newProducer } from '../platform/kafka';
import { OutboxRow, toMessage } from '../domains/events/envelope';

const LEADER_LOCK = 72_420_002;
const CLEANUP_EVERY_MS = 10 * 60_000;

export interface RoleHandle { stop(): Promise<void> }

/**
 * Outbox relay — moves events from every shard's `outbox` table to Redpanda.
 *
 * Per shard node, in one DB transaction:
 *   1. SELECT up to RELAY_BATCH unpublished rows … FOR UPDATE SKIP LOCKED
 *   2. send them to Kafka (acks=all, idempotent producer)
 *   3. mark them published
 * If the send fails the transaction rolls back and the rows are retried next
 * cycle. If the process dies between 2 and 3 the rows are sent again →
 * at-least-once delivery; consumers dedupe on event_id.
 *
 * Payments keep working while Redpanda is down: events just wait in the outbox.
 * One active relay (advisory lock on the catalog), like the reconciler.
 */
export async function startRelay(): Promise<RoleHandle> {
  await ensureTopics();
  const producer = newProducer();
  await producer.connect();

  const leaderConn = new Client({ connectionString: config.CATALOG_URL, application_name: 'scale-hub:relay-leader' });
  await leaderConn.connect();
  // If this connection drops, the lock is gone and another relay may take over:
  // exit so Docker restarts us rather than keep publishing as a non-leader.
  leaderConn.on('error', err => {
    logger.error('Relay leader connection lost — exiting', { error: err.message });
    process.exit(1);
  });

  let stopping = false;
  let isLeader = false;
  let lastCleanup = 0;
  let lastErrorLog = 0;

  const loop = (async () => {
    while (!stopping) {
      let moreWaiting = false;
      try {
        if (!isLeader) {
          const { rows } = await leaderConn.query<{ ok: boolean }>('SELECT pg_try_advisory_lock($1) AS ok', [LEADER_LOCK]);
          isLeader = rows[0]?.ok === true;
          if (isLeader) logger.info('Relay is leader');
        }
        if (isLeader) {
          for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
            const n = await relayNode(nodeId, producer);
            if (n === config.RELAY_BATCH) moreWaiting = true;
          }
          if (Date.now() - lastCleanup > CLEANUP_EVERY_MS) {
            await pruneOutbox();
            lastCleanup = Date.now();
          }
        }
      } catch (err) {
        // Broker down: log at most every 10 s, keep the rows in the outbox.
        if (Date.now() - lastErrorLog > 10_000) {
          logger.error('Relay cycle failed; events stay in the outbox', { error: (err as Error).message });
          lastErrorLog = Date.now();
        }
      }
      if (!moreWaiting) await sleep(config.RELAY_INTERVAL_MS);
    }
  })();

  return {
    async stop() {
      stopping = true;
      await loop;
      await producer.disconnect().catch(() => undefined);
      await leaderConn.end().catch(() => undefined);
      logger.info('Relay stopped');
    },
  };
}

export async function relayNode(nodeId: number, producer: Producer): Promise<number> {
  return withTx(nodePool(nodeId), async c => {
    const { rows } = await c.query<OutboxRow>(
      `SELECT id, event_id, aggregate_type, aggregate_id, event_type, payload, created_at
         FROM outbox WHERE published_at IS NULL
        ORDER BY id LIMIT $1
        FOR UPDATE SKIP LOCKED`,
      [config.RELAY_BATCH],
    );
    if (rows.length === 0) return 0;
    await producer.send({
      topic: config.EVENTS_TOPIC,
      acks: -1,
      timeout: 10_000,
      messages: rows.map(r => toMessage(r, nodeId)),
    });
    await c.query('UPDATE outbox SET published_at = now() WHERE id = ANY($1::bigint[])', [rows.map(r => r.id)]);
    logger.debug('Relayed events', { nodeId, count: rows.length });
    return rows.length;
  });
}

/** Published rows are only kept for a while (they're already in Redpanda). */
async function pruneOutbox(): Promise<void> {
  for (let nodeId = 0; nodeId < nodeCount(); nodeId++) {
    const r = await nodePool(nodeId).query(
      `DELETE FROM outbox WHERE published_at < now() - make_interval(hours => $1)`,
      [config.EVENTS_KEEP_HOURS],
    );
    if (r.rowCount) logger.info('Pruned published outbox rows', { nodeId, deleted: r.rowCount });
  }
}

function sleep(ms: number) {
  return new Promise(r => setTimeout(r, ms));
}
