import { Kafka, logLevel, Partitioners, Producer } from 'kafkajs';
import { config } from '../config';
import { logger } from '../lib/logger';

/**
 * Kafka-protocol client for Redpanda (slice 2). One client per process.
 * Topics are created here with small retention caps so the broker's disk
 * use stays in the tens of MB on a laptop.
 */
let client: Kafka | null = null;

export function kafka(): Kafka {
  if (!client) {
    client = new Kafka({
      clientId: 'scale-hub',
      brokers: config.KAFKA_BROKERS,
      connectionTimeout: 3_000,
      retry: { initialRetryTime: 300, retries: 8 },
      logLevel: logLevel.WARN,
      logCreator: () => ({ level, namespace, log }) => {
        const { message, ...rest } = log;
        // kafkajs warns that limited retries weaken idempotence; that's fine here:
        // a relay resend is deduped by the consumer inbox anyway.
        if (String(message).startsWith('Limiting retries for the idempotent producer')) return;
        const meta = { namespace, error: (rest as { error?: string }).error };
        if (level <= logLevel.ERROR) logger.error(`kafka: ${message}`, meta);
        else logger.warn(`kafka: ${message}`, meta);
      },
    });
  }
  return client;
}

/**
 * Idempotent producer: the broker drops duplicates caused by the client's own
 * retries. (It does NOT dedupe a row the relay re-publishes after a crash —
 * that is what event_id + the consumer inbox are for.)
 */
export function newProducer(): Producer {
  return kafka().producer({
    idempotent: true,
    maxInFlightRequests: 1,
    createPartitioner: Partitioners.DefaultPartitioner,
  });
}

const TOPIC_LIMITS = [
  { name: 'retention.ms', value: String(24 * 3600 * 1000) },     // 1 day
  { name: 'retention.bytes', value: String(32 * 1024 * 1024) },  // 32 MB per partition
  { name: 'segment.bytes', value: String(8 * 1024 * 1024) },     // small segments so retention can delete
];

export async function ensureTopics(): Promise<void> {
  const admin = kafka().admin();
  await admin.connect();
  try {
    const existing = new Set(await admin.listTopics());
    const missing = [
      { topic: config.EVENTS_TOPIC, numPartitions: 3 },
      { topic: config.DLQ_TOPIC, numPartitions: 1 },
    ].filter(t => !existing.has(t.topic));
    if (missing.length === 0) return;
    await admin.createTopics({
      waitForLeaders: true,
      topics: missing.map(t => ({ ...t, replicationFactor: 1, configEntries: TOPIC_LIMITS })),
    });
    logger.info('Created topics', { topics: missing.map(t => t.topic) });
  } finally {
    await admin.disconnect();
  }
}
