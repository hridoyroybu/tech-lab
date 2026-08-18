CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1. Organizations
CREATE TABLE IF NOT EXISTS organizations (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name            VARCHAR(255) NOT NULL,
    slug            VARCHAR(100) UNIQUE NOT NULL,
    max_file_size   INTEGER DEFAULT 52428800,  -- 50 MB
    max_concurrent  INTEGER DEFAULT 3,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 2. External User Mapping (Cognito sub → internal user)
CREATE TABLE IF NOT EXISTS external_user_mapping (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    external_id     VARCHAR(255) UNIQUE NOT NULL,  -- Cognito sub
    email           VARCHAR(255) NOT NULL,
    role            VARCHAR(50) DEFAULT 'member',   -- owner | admin | member
    organization_id UUID NOT NULL REFERENCES organizations(id),
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eum_external_id ON external_user_mapping(external_id);
CREATE INDEX IF NOT EXISTS idx_eum_org_id ON external_user_mapping(organization_id);

-- 3. Jobs
CREATE TABLE IF NOT EXISTS jobs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    user_id         UUID NOT NULL REFERENCES external_user_mapping(id),
    external_user_id VARCHAR(255) NOT NULL,  -- Cognito sub (for quick lookup)
    file_name       VARCHAR(500) NOT NULL,
    original_file_path VARCHAR(1000) NOT NULL,
    processing_type VARCHAR(100) NOT NULL,   -- 'validation' | 'dedup' | 'transform'
    validation_rules JSONB DEFAULT '{}',
    status          VARCHAR(50) DEFAULT 'uploaded',
    progress        INTEGER DEFAULT 0,        -- 0-100
    total_rows      INTEGER DEFAULT 0,
    processed_rows  INTEGER DEFAULT 0,
    valid_rows      INTEGER DEFAULT 0,
    invalid_rows    INTEGER DEFAULT 0,
    error_message   TEXT,
    retry_count     INTEGER DEFAULT 0,
    max_retries     INTEGER DEFAULT 3,
    lock_token      VARCHAR(100),             -- For concurrency control
    locked_at       TIMESTAMPTZ,
    started_at      TIMESTAMPTZ,
    completed_at    TIMESTAMPTZ,
    processing_time_ms INTEGER,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    updated_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_jobs_org_id ON jobs(organization_id);
CREATE INDEX IF NOT EXISTS idx_jobs_status ON jobs(status);
CREATE INDEX IF NOT EXISTS idx_jobs_user_id ON jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_jobs_created_at ON jobs(created_at DESC);

-- 4. Job Events (timeline)
CREATE TABLE IF NOT EXISTS job_events (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id          UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    event_type      VARCHAR(100) NOT NULL,
    message         TEXT,
    metadata        JSONB DEFAULT '{}',
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_job_events_job_id ON job_events(job_id);

-- 5. Uploaded Files
CREATE TABLE IF NOT EXISTS uploaded_files (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id          UUID REFERENCES jobs(id) ON DELETE SET NULL,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    file_name       VARCHAR(500) NOT NULL,
    file_path       VARCHAR(1000) NOT NULL,
    file_size       BIGINT NOT NULL,
    mime_type       VARCHAR(100),
    checksum        VARCHAR(128),             -- SHA-256 of file
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 6. Processed Files
CREATE TABLE IF NOT EXISTS processed_files (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_id          UUID NOT NULL REFERENCES jobs(id) ON DELETE CASCADE,
    file_type       VARCHAR(50) NOT NULL,     -- 'clean' | 'invalid' | 'summary'
    file_name       VARCHAR(500) NOT NULL,
    file_path       VARCHAR(1000) NOT NULL,
    file_size       BIGINT,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_processed_files_job_id ON processed_files(job_id);

-- 7. Audit Logs
CREATE TABLE IF NOT EXISTS audit_logs (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    user_id         UUID REFERENCES external_user_mapping(id),
    action          VARCHAR(100) NOT NULL,
    resource_type   VARCHAR(100),
    resource_id     UUID,
    metadata        JSONB DEFAULT '{}',
    ip_address      VARCHAR(45),
    request_id      VARCHAR(100),
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_org_id ON audit_logs(organization_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs(created_at DESC);

-- 8. Idempotency Keys
CREATE TABLE IF NOT EXISTS idempotency_keys (
    key             VARCHAR(255) PRIMARY KEY,
    organization_id UUID NOT NULL REFERENCES organizations(id),
    user_id         UUID NOT NULL REFERENCES external_user_mapping(id),
    response_status INTEGER NOT NULL,
    response_body   JSONB NOT NULL,
    created_at      TIMESTAMPTZ DEFAULT NOW(),
    expires_at      TIMESTAMPTZ NOT NULL  -- Auto-cleanup after 24h
);

-- 9. Webhook Deliveries
CREATE TABLE IF NOT EXISTS webhook_deliveries (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    organization_id UUID NOT NULL REFERENCES organizations(id),
    job_id          UUID NOT NULL REFERENCES jobs(id),
    webhook_url     VARCHAR(2000) NOT NULL,
    payload         JSONB NOT NULL,
    status          VARCHAR(50) DEFAULT 'pending',
    response_status INTEGER,
    response_body   TEXT,
    hmac_signature  VARCHAR(128),
    attempt_count   INTEGER DEFAULT 0,
    max_attempts    INTEGER DEFAULT 5,
    next_retry_at   TIMESTAMPTZ,
    delivered_at    TIMESTAMPTZ,
    created_at      TIMESTAMPTZ DEFAULT NOW()
);

-- 10. API Metrics
CREATE TABLE IF NOT EXISTS api_metrics (
    id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    method          VARCHAR(10) NOT NULL,
    path            VARCHAR(500) NOT NULL,
    status_code     INTEGER NOT NULL,
    duration_ms     INTEGER NOT NULL,
    user_id         UUID,
    organization_id UUID,
    request_id      VARCHAR(100),
    created_at      TIMESTAMPTZ DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_api_metrics_created ON api_metrics(created_at DESC);
