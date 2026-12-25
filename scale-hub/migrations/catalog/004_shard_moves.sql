-- Lab: live moves of a logical shard from one node to another.
-- Requested by the API, executed by the reconciler leader (one at a time).
CREATE TABLE IF NOT EXISTS shard_moves (
  id            bigserial   PRIMARY KEY,
  logical_shard smallint    NOT NULL CHECK (logical_shard BETWEEN 0 AND 63),
  from_node     smallint    NOT NULL,
  to_node       smallint    NOT NULL,
  status        text        NOT NULL DEFAULT 'REQUESTED'
    CHECK (status IN ('REQUESTED', 'COPYING', 'FROZEN', 'SWITCHED', 'DONE', 'FAILED')),
  detail        jsonb       NOT NULL DEFAULT '{}',
  error         text,
  frozen_ms     integer,
  requested_at  timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  finished_at   timestamptz
);
-- At most one move in flight.
CREATE UNIQUE INDEX IF NOT EXISTS uq_shard_moves_active ON shard_moves ((true))
  WHERE status IN ('REQUESTED', 'COPYING', 'FROZEN', 'SWITCHED');
