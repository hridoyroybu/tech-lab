-- Slice 3: one-time gateway request ids (replay protection), shared by all
-- API replicas. Rows expire after 2x the timestamp tolerance and are pruned.
CREATE TABLE IF NOT EXISTS gateway_nonces (
  request_id text        PRIMARY KEY,
  expires_at timestamptz NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_gateway_nonces_expires ON gateway_nonces (expires_at);
