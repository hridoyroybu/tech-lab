-- Lab: move a logical shard between nodes while it is in use.
--
-- owned_shards.state on each node:
--   ACTIVE    normal: the app reads and writes these rows here
--   FROZEN    source node during the final catch-up copy: every write is
--             refused with SQLSTATE SH002 (the API answers 503, clients retry)
--   INCOMING  target node while rows are being copied in: only the copier
--             (session setting scale.copier = 'on') may write; the app gets SH001
-- A shard with no row here is not owned → SH001 (WRONG_SHARD), as before.
ALTER TABLE owned_shards ADD COLUMN IF NOT EXISTS state text NOT NULL DEFAULT 'ACTIVE'
  CHECK (state IN ('ACTIVE', 'FROZEN', 'INCOMING'));

CREATE OR REPLACE FUNCTION assert_writable_shard() RETURNS trigger AS $$
DECLARE
  s text;
BEGIN
  SELECT state INTO s FROM owned_shards WHERE logical_shard = NEW.shard_id;
  IF s = 'ACTIVE' THEN
    RETURN NEW;
  ELSIF s = 'INCOMING' AND current_setting('scale.copier', true) = 'on' THEN
    RETURN NEW;
  ELSIF s = 'FROZEN' THEN
    RAISE EXCEPTION 'SHARD_FROZEN: logical shard % is being moved; retry shortly', NEW.shard_id
      USING ERRCODE = 'SH002';
  END IF;
  RAISE EXCEPTION 'WRONG_SHARD: logical shard % is not owned by this node', NEW.shard_id
    USING ERRCODE = 'SH001';
END $$ LANGUAGE plpgsql;

-- Guard every write (not only inserts / shard_id changes): balance and status
-- updates must also stop while a shard is frozen.
DROP TRIGGER IF EXISTS accounts_owned_shard ON accounts;
DROP TRIGGER IF EXISTS payments_owned_shard ON payments;
DROP TRIGGER IF EXISTS ledger_owned_shard ON ledger_entries;
CREATE OR REPLACE TRIGGER accounts_writable_shard BEFORE INSERT OR UPDATE ON accounts
  FOR EACH ROW EXECUTE FUNCTION assert_writable_shard();
CREATE OR REPLACE TRIGGER payments_writable_shard BEFORE INSERT OR UPDATE ON payments
  FOR EACH ROW EXECUTE FUNCTION assert_writable_shard();
CREATE OR REPLACE TRIGGER payment_events_writable_shard BEFORE INSERT OR UPDATE ON payment_events
  FOR EACH ROW EXECUTE FUNCTION assert_writable_shard();
CREATE OR REPLACE TRIGGER ledger_writable_shard BEFORE INSERT OR UPDATE ON ledger_entries
  FOR EACH ROW EXECUTE FUNCTION assert_writable_shard();

-- "Live" rows = rows of shards this node really serves (ACTIVE or FROZEN).
-- Scatter-gather reads and invariant checks use these, so a half-copied
-- INCOMING shard (or a moved-away shard not cleaned up yet) is never counted twice.
CREATE OR REPLACE VIEW live_accounts AS
  SELECT t.* FROM accounts t JOIN owned_shards o ON o.logical_shard = t.shard_id AND o.state <> 'INCOMING';
CREATE OR REPLACE VIEW live_payments AS
  SELECT t.* FROM payments t JOIN owned_shards o ON o.logical_shard = t.shard_id AND o.state <> 'INCOMING';
CREATE OR REPLACE VIEW live_ledger_entries AS
  SELECT t.* FROM ledger_entries t JOIN owned_shards o ON o.logical_shard = t.shard_id AND o.state <> 'INCOMING';
