import { PAYMENT_STATUSES, PaymentStatus } from '../payments/state';

/**
 * Wire format of events on the `payments.events` topic.
 *
 * The relay wraps each outbox row in this envelope. `event_id` is the
 * dedupe key: the relay is at-least-once (it can publish a row again if it
 * crashes after sending but before marking it published), so every
 * consumer must ignore an event_id it has already applied (inbox table).
 */
export interface EventEnvelope {
  event_id: string;
  event_type: string;
  aggregate_type: string;
  aggregate_id: string;
  occurred_at: string;
  source_node: number;
  payload: Record<string, unknown>;
}

export interface OutboxRow {
  id: string;
  event_id: string;
  aggregate_type: string;
  aggregate_id: string;
  event_type: string;
  payload: Record<string, unknown>;
  created_at: Date;
}

export interface OutMessage {
  key: string;
  value: string;
  headers: Record<string, string>;
}

/**
 * Message key = account id, so all events of one account land on the same
 * partition and are consumed in order.
 */
export function toMessage(row: OutboxRow, sourceNode: number): OutMessage {
  const envelope: EventEnvelope = {
    event_id: row.event_id,
    event_type: row.event_type,
    aggregate_type: row.aggregate_type,
    aggregate_id: row.aggregate_id,
    occurred_at: new Date(row.created_at).toISOString(),
    source_node: sourceNode,
    payload: row.payload,
  };
  const accountId = typeof row.payload['account_id'] === 'string' ? row.payload['account_id'] : row.aggregate_id;
  return {
    key: accountId,
    value: JSON.stringify(envelope),
    headers: { event_id: row.event_id, event_type: row.event_type },
  };
}

/** A message that can never be processed (bad JSON, missing fields). Goes to the DLQ, not retried. */
export class PoisonMessageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PoisonMessageError';
  }
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function parseEnvelope(value: Buffer | string | null | undefined): EventEnvelope {
  if (value == null || value.length === 0) throw new PoisonMessageError('empty message');
  let raw: unknown;
  try {
    raw = JSON.parse(value.toString());
  } catch {
    throw new PoisonMessageError('value is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new PoisonMessageError('value is not an object');
  const e = raw as Record<string, unknown>;
  if (typeof e['event_id'] !== 'string' || !UUID_RE.test(e['event_id'])) throw new PoisonMessageError('event_id missing or not a UUID');
  if (typeof e['event_type'] !== 'string' || !e['event_type']) throw new PoisonMessageError('event_type missing');
  if (typeof e['occurred_at'] !== 'string' || Number.isNaN(Date.parse(e['occurred_at']))) throw new PoisonMessageError('occurred_at missing or invalid');
  if (typeof e['payload'] !== 'object' || e['payload'] === null) throw new PoisonMessageError('payload missing');
  return e as unknown as EventEnvelope;
}

export interface PaymentFact {
  day: string;          // YYYY-MM-DD (UTC)
  currency: string;
  status: PaymentStatus;
  amountMinor: number;
}

/** Extracts what the payment_stats projection needs; throws PoisonMessageError if the payload is invalid. */
export function paymentFact(e: EventEnvelope): PaymentFact {
  const p = e.payload;
  const status = p['to_status'];
  if (typeof status !== 'string' || !(PAYMENT_STATUSES as readonly string[]).includes(status)) {
    throw new PoisonMessageError('payload.to_status invalid');
  }
  const currency = p['currency'];
  if (typeof currency !== 'string' || !/^[A-Z]{3}$/.test(currency)) throw new PoisonMessageError('payload.currency invalid');
  // amount_minor is a Postgres bigint, serialised as a string by pg.
  const amount = Number(p['amount_minor']);
  if (!Number.isSafeInteger(amount) || amount < 0) throw new PoisonMessageError('payload.amount_minor invalid');
  return { day: new Date(e.occurred_at).toISOString().slice(0, 10), currency, status: status as PaymentStatus, amountMinor: amount };
}
