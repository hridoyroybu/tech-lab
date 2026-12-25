-- Files lab: resumable multipart uploads to object storage + expiring share links.
CREATE TABLE IF NOT EXISTS files (
  file_id      uuid        PRIMARY KEY,
  owner        text        NOT NULL,
  name         text        NOT NULL,
  content_type text        NOT NULL,
  size_bytes   bigint      NOT NULL CHECK (size_bytes > 0),
  part_size    integer     NOT NULL,
  parts_total  integer     NOT NULL,
  object_key   text        NOT NULL UNIQUE,
  upload_id    text,
  status       text        NOT NULL DEFAULT 'UPLOADING' CHECK (status IN ('UPLOADING', 'READY')),
  etag         text,
  created_at   timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_files_owner ON files (owner, created_at DESC);

-- Only a hash of the token is stored: a leaked table can't be used to download.
CREATE TABLE IF NOT EXISTS file_shares (
  token_hash  bytea       PRIMARY KEY,
  file_id     uuid        NOT NULL REFERENCES files(file_id) ON DELETE CASCADE,
  expires_at  timestamptz NOT NULL,
  revoked_at  timestamptz,
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_file_shares_file ON file_shares (file_id);
