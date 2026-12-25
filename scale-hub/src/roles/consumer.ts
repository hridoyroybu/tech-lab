import { KafkaMessage, Producer } from 'kafkajs';
import { config } from '../config';
import { invalidateAccount } from '../domains/cache/account-cache';
import { logger } from '../lib/logger';
import { catalog, withTx } from '../platform/db';
import { ensureTopics, kafka, newProducer } from '../platform/kafka';
import { EventEnvelope, parseEnvelope, PaymentFact, paymentFact, PoisonMessageError } from '../domains/events/envelope';
import type { RoleHandle } from './relay';

export const CONSUMER_NAME = 'payment-stats';
const PRUNE_EVERY_MS = 10 * 60_000;

/**
 * Projection consumer: payments.events → payment_stats (catalog DB).
 *
 * - Exactly-once *effect* on top of at-least-once delivery: the inbox row
 *   and the projection update commit in one transaction; a redelivered
 *   event_id inserts nothing and is counted as a duplicate.
 * - Poison messages (bad JSON / invalid fields) can never succeed, so they
 *   go to the DLQ topic + dead_letters table and the partition moves on.
 * - Transient failures (DB down) are NOT dead-lettered: they are retried and,
 *   if still failing, thrown so kafkajs restarts the consumer without
 *   committing the offset (the partition waits; nothing is lost).
 */
export async function startConsumer(): Promise<RoleHandle> {
  await ensureTopics();
  await catalog().query('INSERT INTO consumer_counters (consumer) VALUES ($1) ON CONFLICT DO NOTHING', [CONSUMER_NAME]);

  const dlq = newProducer();
  await dlq.connect();
  const consumer = kafka().consumer({
    groupId: `scale-hub.${CONSUMER_NAME}`,
    sessionTimeout: 15_000,
    heartbeatInterval: 3_000,
  });
  await consumer.connect();
  await consumer.subscribe({ topic: config.EVENTS_TOPIC, fromBeginning: true });
  await consumer.run({
    eachMessage: async ({ topic, partition, message }) => handleMessage(topic, partition, message, dlq),
  });
  logger.info('Consumer running', { consumer: CONSUMER_NAME, topic: config.EVENTS_TOPIC });

  const pruneTimer = setInterval(() => void pruneInbox(), PRUNE_EVERY_MS);
  pruneTimer.unref();

  return {
    async stop() {
      clearInterval(pruneTimer);
      await consumer.disconnect().catch(() => undefined);
      await dlq.disconnect().catch(() => undefined);
      logger.info('Consumer stopped');
    },
  };
}

async function handleMessage(topic: string, partition: number, message: KafkaMessage, dlq: Producer): Promise<void> {
  let envelope: EventEnvelope;
  let fact: PaymentFact | null;
  try {
    envelope = parseEnvelope(message.value);
    // Other event families may share the topic later; skip what we don't project.
    fact = envelope.event_type.startsWith('payment.') ? paymentFact(envelope) : null;
  } catch (err) {
    if (err instanceof PoisonMessageError) return deadLetter(topic, partition, message, err, dlq);
    throw err;
  }
  if (!fact) return;
  const applied = await withRetry(() => applyFact(envelope.event_id, fact));
  // Event-driven cache invalidation: catches changes the API didn't make
  // itself (e.g. the reconciler settling an UNKNOWN payment).
  const accountId = envelope.payload['account_id'];
  if (typeof accountId === 'string') await invalidateAccount(accountId);
  if (!applied) logger.info('Duplicate event ignored', { eventId: envelope.event_id, partition, offset: message.offset });
}

/** Returns false if this event was already applied (inbox hit). */
export async function applyFact(eventId: string, f: PaymentFact): Promise<boolean> {
  return withTx(catalog(), async c => {
    const inbox = await c.query(
      'INSERT INTO inbox (consumer, event_id) VALUES ($1, $2) ON CONFLICT DO NOTHING', [CONSUMER_NAME, eventId]);
    if (inbox.rowCount === 0) {
      await c.query('UPDATE consumer_counters SET duplicates = duplicates + 1, updated_at = now() WHERE consumer = $1', [CONSUMER_NAME]);
      return false;
    }
    await c.query(
      `INSERT INTO payment_stats (day, currency, status, transitions, amount_minor)
       VALUES ($1, $2, $3, 1, $4)
       ON CONFLICT (day, currency, status) DO UPDATE
         SET transitions  = payment_stats.transitions + 1,
             amount_minor = payment_stats.amount_minor + EXCLUDED.amount_minor,
             updated_at   = now()`,
      [f.day, f.currency, f.status, f.amountMinor]);
    await c.query('UPDATE consumer_counters SET processed = processed + 1, updated_at = now() WHERE consumer = $1', [CONSUMER_NAME]);
    return true;
  });
}

async function deadLetter(topic: string, partition: number, message: KafkaMessage, err: Error, dlq: Producer): Promise<void> {
  const raw = (message.value?.toString() ?? '').slice(0, 4000);
  const eventId = /"event_id"\s*:\s*"([0-9a-f-]{36})"/i.exec(raw)?.[1] ?? null;
  // Topic first: if we crash after this, redelivery sends it again (DLQ is
  // at-least-once too) but the table insert below stays unique per offset.
  await dlq.send({
    topic: config.DLQ_TOPIC,
    acks: -1,
    messages: [{
      key: message.key,
      value: message.value,
      headers: { 'x-error': err.message, 'x-source': `${topic}/${partition}/${message.offset}` },
    }],
  });
  await withRetry(() => withTx(catalog(), async c => {
    const r = await c.query(
      `INSERT INTO dead_letters (consumer, topic, kafka_partition, kafka_offset, event_id, error, raw)
       VALUES ($1, $2, $3, $4, $5, $6, $7) ON CONFLICT (topic, kafka_partition, kafka_offset) DO NOTHING`,
      [CONSUMER_NAME, topic, partition, message.offset, eventId, err.message, raw]);
    if (r.rowCount) {
      await c.query('UPDATE consumer_counters SET dead_lettered = dead_lettered + 1, updated_at = now() WHERE consumer = $1', [CONSUMER_NAME]);
    }
  }));
  logger.warn('Message dead-lettered', { partition, offset: message.offset, error: err.message });
}

async function withRetry<T>(fn: () => Promise<T>): Promise<T> {
  const delays = [200, 1000, 3000];
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (err) {
      const delay = delays[i];
      if (delay === undefined) throw err;
      logger.warn('Consumer step failed; retrying', { attempt: i + 1, error: (err as Error).message });
      await new Promise(r => setTimeout(r, delay));
    }
  }
}

async function pruneInbox(): Promise<void> {
  // Keep inbox rows longer than the topic retention (1 day), so any event
  // that can still be redelivered is still recognised.
  try {
    const r = await catalog().query(
      'DELETE FROM inbox WHERE processed_at < now() - make_interval(hours => $1)', [config.EVENTS_KEEP_HOURS * 7]);
    if (r.rowCount) logger.info('Pruned inbox', { deleted: r.rowCount });
  } catch (err) {
    logger.warn('Inbox prune failed', { error: (err as Error).message });
  }
}
