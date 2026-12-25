-- Slice 2: read side of the event pipeline (Redpanda → consumer → here).
-- Lives in the catalog DB because a read model / analytics view is not sharded.

-- Inbox: one row per event a consumer has applied. Inserting it in the same
-- transaction as the projection update makes a redelivered event a no-op.
CREATE TABLE IF NOT EXISTS inbox (
  consumer     text        NOT NULL,
  event_id     uuid        NOT NULL,
  processed_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (consumer, event_id)
);
CREATE INDEX IF NOT EXISTS idx_inbox_processed_at ON inbox (processed_at);

-- Projection: how many payments entered each status, per day and currency.
-- SUCCEEDED amount here must eventually equal what the shards credited.
CREATE TABLE IF NOT EXISTS payment_stats (
  day          date        NOT NULL,
  currency     text        NOT NULL,
  status       text        NOT NULL,
  transitions  bigint      NOT NULL DEFAULT 0,
  amount_minor bigint      NOT NULL DEFAULT 0,
  updated_at   timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (day, currency, status)
);

CREATE TABLE IF NOT EXISTS consumer_counters (
  consumer      text        PRIMARY KEY,
  processed     bigint      NOT NULL DEFAULT 0,
  duplicates    bigint      NOT NULL DEFAULT 0,
  dead_lettered bigint      NOT NULL DEFAULT 0,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Poison messages (also published to the DLQ topic). Unique per Kafka
-- position, so a redelivered poison message is recorded once.
CREATE TABLE IF NOT EXISTS dead_letters (
  id              bigserial   PRIMARY KEY,
  consumer        text        NOT NULL,
  topic           text        NOT NULL,
  kafka_partition int         NOT NULL,
  kafka_offset    bigint      NOT NULL,
  event_id        uuid,
  error           text        NOT NULL,
  raw             text        NOT NULL,
  created_at      timestamptz NOT NULL DEFAULT now(),
  UNIQUE (topic, kafka_partition, kafka_offset)
);
