-- Schema for every shard node. Each node holds the rows of the logical
-- shards it owns; every sharded table carries shard_id so moving a logical
-- shard later is a filtered copy.

-- ── Ownership guard ──────────────────────────────────────────────
-- A node refuses rows for logical shards it does not own. A router with a
-- stale shard map gets SQLSTATE SH001 (WRONG_SHARD), reloads, and retries.
CREATE TABLE IF NOT EXISTS owned_shards (
  logical_shard smallint PRIMARY KEY CHECK (logical_shard BETWEEN 0 AND 63)
);

CREATE OR REPLACE FUNCTION assert_owned_shard() RETURNS trigger AS $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM owned_shards WHERE logical_shard = NEW.shard_id) THEN
    RAISE EXCEPTION 'WRONG_SHARD: logical shard % is not owned by this node', NEW.shard_id
      USING ERRCODE = 'SH001';
  END IF;
  RETURN NEW;
END $$ LANGUAGE plpgsql;

-- ── Accounts (wallets) ───────────────────────────────────────────
-- Money is always integer minor units (cents). Never floats.
CREATE TABLE IF NOT EXISTS accounts (
  account_id    uuid PRIMARY KEY,
  shard_id      smallint NOT NULL,
  owner         text     NOT NULL,
  currency      char(3)  NOT NULL,
  balance_minor bigint   NOT NULL DEFAULT 0 CHECK (balance_minor >= 0),
  version       integer  NOT NULL DEFAULT 0,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now()
);
CREATE OR REPLACE TRIGGER accounts_owned_shard BEFORE INSERT OR UPDATE OF shard_id ON accounts
  FOR EACH ROW EXECUTE FUNCTION assert_owned_shard();

-- ── Payments (card top-ups through the PSP) ──────────────────────
-- State machine:
--   PROCESSING ──psp ok──▶ SUCCEEDED
--       │  └──psp declined──▶ FAILED
--       └──timeout / 5xx / crash──▶ UNKNOWN ──reconciler asks PSP──▶ SUCCEEDED | FAILED
CREATE TABLE IF NOT EXISTS payments (
  payment_id    uuid PRIMARY KEY,
  shard_id      smallint NOT NULL,
  account_id    uuid     NOT NULL REFERENCES accounts(account_id),
  amount_minor  bigint   NOT NULL CHECK (amount_minor > 0),
  currency      char(3)  NOT NULL,
  status        text     NOT NULL CHECK (status IN ('PROCESSING', 'SUCCEEDED', 'FAILED', 'UNKNOWN')),
  -- Client's Idempotency-Key, unique per account; request_hash detects key reuse with a different body.
  client_key    text     NOT NULL,
  request_hash  text     NOT NULL,
  -- Our idempotency key towards the PSP: every retry of this payment reuses it,
  -- so the PSP can never charge twice for one payment.
  psp_key       uuid     NOT NULL UNIQUE,
  psp_ref       text,
  failure_code  text,
  attempt       integer  NOT NULL DEFAULT 1,
  -- Set in the same transaction that posts the ledger entries. Together with
  -- the single-winner status UPDATE this makes the credit exactly-once.
  ledger_posted_at timestamptz,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, client_key)
);
CREATE INDEX IF NOT EXISTS idx_payments_account_created ON payments (account_id, created_at DESC);
-- Reconciler's work queue: only the few unresolved rows are indexed.
CREATE INDEX IF NOT EXISTS idx_payments_unresolved ON payments (updated_at)
  WHERE status IN ('PROCESSING', 'UNKNOWN');
CREATE OR REPLACE TRIGGER payments_owned_shard BEFORE INSERT OR UPDATE OF shard_id ON payments
  FOR EACH ROW EXECUTE FUNCTION assert_owned_shard();

-- ── Monthly range partitions ─────────────────────────────────────
-- Creates partitions for the current month and `months_ahead` more.
-- The reconciler calls this periodically so inserts never hit a missing
-- partition; a DEFAULT partition is the safety net.
CREATE OR REPLACE FUNCTION ensure_monthly_partitions(parent regclass, months_ahead int) RETURNS int AS $$
DECLARE
  m date := date_trunc('month', now())::date;
  created int := 0;
  part text;
BEGIN
  FOR i IN 0..months_ahead LOOP
    part := format('%s_%s', parent::text, to_char(m, 'YYYY_MM'));
    IF to_regclass(part) IS NULL THEN
      EXECUTE format('CREATE TABLE %I PARTITION OF %s FOR VALUES FROM (%L) TO (%L)',
                     part, parent, m, (m + interval '1 month')::date);
      created := created + 1;
    END IF;
    m := (m + interval '1 month')::date;
  END LOOP;
  RETURN created;
END $$ LANGUAGE plpgsql;

-- ── Payment events (audit trail of every transition) ─────────────
CREATE TABLE IF NOT EXISTS payment_events (
  event_id    uuid        NOT NULL,
  payment_id  uuid        NOT NULL,
  shard_id    smallint    NOT NULL,
  from_status text,
  to_status   text        NOT NULL,
  reason      text        NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (event_id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE IF NOT EXISTS payment_events_default PARTITION OF payment_events DEFAULT;
CREATE INDEX IF NOT EXISTS idx_payment_events_payment ON payment_events (payment_id, created_at);
SELECT ensure_monthly_partitions('payment_events', 2);

-- ── Ledger (double entry) ────────────────────────────────────────
-- Every money movement is a transaction (txn_id) of entries whose debits
-- equal credits. ledger_account is 'acct:<uuid>' for customer wallets or a
-- system account such as 'psp_clearing'.
-- For a payment, txn_id = payment_id. A second posting is prevented by the
-- payment row: only the transaction that moves it to SUCCEEDED posts.
CREATE TABLE IF NOT EXISTS ledger_entries (
  entry_id       uuid        NOT NULL,
  txn_id         uuid        NOT NULL,
  shard_id       smallint    NOT NULL,
  ledger_account text        NOT NULL,
  direction      char(1)     NOT NULL CHECK (direction IN ('D', 'C')),
  amount_minor   bigint      NOT NULL CHECK (amount_minor > 0),
  created_at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (entry_id, created_at)
) PARTITION BY RANGE (created_at);
CREATE TABLE IF NOT EXISTS ledger_entries_default PARTITION OF ledger_entries DEFAULT;
CREATE INDEX IF NOT EXISTS idx_ledger_account_created ON ledger_entries (ledger_account, created_at);
CREATE INDEX IF NOT EXISTS idx_ledger_txn ON ledger_entries (txn_id);
SELECT ensure_monthly_partitions('ledger_entries', 2);
-- BEFORE ROW triggers on a partitioned table apply to all partitions (PG 13+).
CREATE OR REPLACE TRIGGER ledger_owned_shard BEFORE INSERT ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION assert_owned_shard();

-- ── Transactional outbox ─────────────────────────────────────────
-- Written in the same transaction as the state change. Slice 2 adds the
-- relay that publishes unpublished rows to Redpanda.
CREATE TABLE IF NOT EXISTS outbox (
  id             bigserial   PRIMARY KEY,
  event_id       uuid        NOT NULL UNIQUE,
  aggregate_type text        NOT NULL,
  aggregate_id   uuid        NOT NULL,
  event_type     text        NOT NULL,
  payload        jsonb       NOT NULL,
  created_at     timestamptz NOT NULL DEFAULT now(),
  published_at   timestamptz
);
CREATE INDEX IF NOT EXISTS idx_outbox_unpublished ON outbox (id) WHERE published_at IS NULL;
