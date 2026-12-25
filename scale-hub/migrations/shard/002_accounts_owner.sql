-- Slice 3: "my accounts" is a scatter-gather by owner across every shard node.
CREATE INDEX IF NOT EXISTS idx_accounts_owner ON accounts (owner, created_at DESC);
