-- Catalog database: global, small, read mostly.
-- The 64 logical shards and which physical node owns each one.
-- Rows are seeded by the migrate role (it knows how many nodes are configured).

CREATE TABLE IF NOT EXISTS shard_map (
  logical_shard smallint PRIMARY KEY CHECK (logical_shard BETWEEN 0 AND 63),
  node_id       smallint NOT NULL CHECK (node_id >= 0),
  state         text     NOT NULL DEFAULT 'ACTIVE' CHECK (state IN ('ACTIVE', 'MIGRATING', 'READ_ONLY')),
  version       bigint   NOT NULL DEFAULT 1,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

COMMENT ON TABLE shard_map IS 'logical shard -> physical node; routers cache it by max(version)';
