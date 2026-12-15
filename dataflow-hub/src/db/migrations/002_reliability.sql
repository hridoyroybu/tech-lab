-- 002 — reliability fixes
--   * idempotent result files (one row per job + file type)
--   * soft delete so a job deleted mid-processing never breaks the worker
--   * idempotency key bookkeeping for uploads

-- 1. processed_files: keep only the newest row per (job_id, file_type), then
--    enforce uniqueness so retries upsert instead of duplicating.
DELETE FROM processed_files a
USING processed_files b
WHERE a.job_id = b.job_id
  AND a.file_type = b.file_type
  AND (a.created_at, a.id) < (b.created_at, b.id);

CREATE UNIQUE INDEX IF NOT EXISTS uq_processed_files_job_type
    ON processed_files (job_id, file_type);

-- 2. jobs: soft delete. Deleted jobs disappear from the API; the worker sees
--    the flag at its next progress tick, stops, and cleans up files.
ALTER TABLE jobs ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

CREATE INDEX IF NOT EXISTS idx_jobs_org_created_live
    ON jobs (organization_id, created_at DESC)
    WHERE deleted_at IS NULL;

-- 3. idempotency_keys: remember which request a key belonged to and whether
--    it is still in flight.
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS request_hash VARCHAR(128);
ALTER TABLE idempotency_keys ADD COLUMN IF NOT EXISTS status VARCHAR(20) NOT NULL DEFAULT 'completed';

CREATE INDEX IF NOT EXISTS idx_idempotency_keys_expires
    ON idempotency_keys (expires_at);
