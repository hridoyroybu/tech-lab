import { pool } from '../db/pool';
import { Job, ProcessingType, ExternalUserMapping, ACTIVE_JOB_STATUSES } from '../types';
import { UserContext } from '../middleware/request-context';
import { AppError, ConflictError, NotFoundError } from '../lib/errors';
import { logger } from '../lib/logger';
import { outputPathsFor, removeQuietly } from './csv-processor.service';
import { getCsvQueue } from '../queue/queue';

// Small in-process cache of Cognito sub → user mapping. Mappings never change
// once created, so caching avoids a DB round trip on every request.
const USER_CACHE_TTL_MS = 60_000;
const USER_CACHE_MAX = 1_000;
const userCache = new Map<string, { user: ExternalUserMapping; expiresAt: number }>();

export const JOBS_PAGE_MAX = 100;

export interface IdempotencyRecord {
  status: 'in_progress' | 'completed';
  request_hash: string | null;
  response_status: number;
  response_body: unknown;
}

export class JobService {
  /**
   * Returns the caller's user mapping, auto-provisioning an organization and
   * mapping on first use.
   *
   * Tenancy decision: DataFlowHub is the source of truth for organization
   * membership. The gateway only vouches for *who* the user is (Cognito sub +
   * email); it does not pass an organization.
   *
   * Race-safe: two concurrent first requests both try to insert; the loser's
   * insert is a no-op (ON CONFLICT DO NOTHING), its transaction is rolled back
   * (discarding its would-be org) and it reads the winner's row.
   */
  async getOrCreateUser(userCtx: UserContext): Promise<ExternalUserMapping> {
    const cached = userCache.get(userCtx.userId);
    if (cached && cached.expiresAt > Date.now()) return cached.user;

    const existing = await pool.query<ExternalUserMapping>(
      'SELECT * FROM external_user_mapping WHERE external_id = $1',
      [userCtx.userId],
    );
    if (existing.rows[0]) return this.remember(existing.rows[0]);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const localPart = (userCtx.email.split('@')[0] || 'user').slice(0, 60);
      const { rows: orgRows } = await client.query<{ id: string }>(
        `INSERT INTO organizations (name, slug) VALUES ($1, $2) RETURNING id`,
        [`${localPart}'s Organization`, `${localPart}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`],
      );

      const { rows: inserted } = await client.query<ExternalUserMapping>(
        `INSERT INTO external_user_mapping (external_id, email, role, organization_id)
         VALUES ($1, $2, 'owner', $3)
         ON CONFLICT (external_id) DO NOTHING
         RETURNING *`,
        [userCtx.userId, userCtx.email, orgRows[0].id],
      );

      if (inserted[0]) {
        await client.query('COMMIT');
        return this.remember(inserted[0]);
      }

      // Lost the race — undo our org and use the row the other request created.
      await client.query('ROLLBACK');
      const { rows } = await pool.query<ExternalUserMapping>(
        'SELECT * FROM external_user_mapping WHERE external_id = $1',
        [userCtx.userId],
      );
      return this.remember(rows[0]);
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  private remember(user: ExternalUserMapping): ExternalUserMapping {
    if (userCache.size >= USER_CACHE_MAX) {
      // Drop the oldest entry (Map keeps insertion order).
      const oldest = userCache.keys().next().value;
      if (oldest !== undefined) userCache.delete(oldest);
    }
    userCache.set(user.external_id, { user, expiresAt: Date.now() + USER_CACHE_TTL_MS });
    return user;
  }

  async createJob(
    user: ExternalUserMapping,
    fileDetails: { fileName: string; filePath: string; fileSize: number; checksum: string },
    processingType: ProcessingType,
    validationRules: Record<string, unknown>,
  ): Promise<Job> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const { rows: jobRows } = await client.query<Job>(
        `INSERT INTO jobs (
          organization_id, user_id, external_user_id, file_name, original_file_path,
          processing_type, validation_rules, status
        ) VALUES ($1, $2, $3, $4, $5, $6, $7, 'uploaded') RETURNING *`,
        [
          user.organization_id,
          user.id,
          user.external_id,
          fileDetails.fileName,
          fileDetails.filePath,
          processingType,
          JSON.stringify(validationRules),
        ],
      );
      const job = jobRows[0];

      await client.query(
        `INSERT INTO uploaded_files (job_id, organization_id, file_name, file_path, file_size, checksum)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [job.id, user.organization_id, fileDetails.fileName, fileDetails.filePath, fileDetails.fileSize, fileDetails.checksum],
      );

      await client.query(
        `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'job_created', 'Job created and file uploaded')`,
        [job.id],
      );

      await client.query('COMMIT');
      return job;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async getJobs(userCtx: UserContext, limit = 10, offset = 0) {
    const user = await this.getOrCreateUser(userCtx);

    const { rows } = await pool.query(
      `SELECT id, file_name, processing_type, status, progress,
              total_rows, valid_rows, invalid_rows, error_message, created_at, completed_at
         FROM jobs
        WHERE organization_id = $1 AND deleted_at IS NULL
        ORDER BY created_at DESC
        LIMIT $2 OFFSET $3`,
      [user.organization_id, limit, offset],
    );

    const { rows: countRows } = await pool.query<{ count: string }>(
      `SELECT COUNT(*) FROM jobs WHERE organization_id = $1 AND deleted_at IS NULL`,
      [user.organization_id],
    );
    const total = parseInt(countRows[0].count, 10);

    return {
      data: rows,
      pagination: {
        page: Math.floor(offset / limit) + 1,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  async getJobById(jobId: string, userCtx: UserContext): Promise<Job> {
    const user = await this.getOrCreateUser(userCtx);
    const { rows } = await pool.query<Job>(
      `SELECT * FROM jobs WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL`,
      [jobId, user.organization_id],
    );
    if (rows.length === 0) {
      throw new NotFoundError('Job', jobId);
    }
    const job = rows[0];

    const [{ rows: eventRows }, { rows: fileRows }] = await Promise.all([
      pool.query(
        `SELECT id, event_type, message, metadata, created_at
           FROM job_events WHERE job_id = $1 ORDER BY created_at ASC`,
        [jobId],
      ),
      pool.query(
        `SELECT id, file_type, file_name, file_size, created_at
           FROM processed_files WHERE job_id = $1 ORDER BY created_at ASC`,
        [jobId],
      ),
    ]);

    // Never expose server file paths to clients.
    const { original_file_path: _hidden, ...publicJob } = job;
    return { ...publicJob, events: eventRows, processed_files: fileRows } as Job;
  }

  async getProcessedFile(jobId: string, fileType: 'clean' | 'invalid', userCtx: UserContext) {
    await this.getJobById(jobId, userCtx); // ownership + not deleted
    const { rows } = await pool.query<{ file_path: string; file_name: string }>(
      'SELECT file_path, file_name FROM processed_files WHERE job_id = $1 AND file_type = $2',
      [jobId, fileType],
    );
    return rows[0] ?? null;
  }

  async markQueued(jobId: string): Promise<void> {
    // Only from 'uploaded': a fast worker may already have started, or even finished, this job.
    await pool.query(`UPDATE jobs SET status = 'queued', updated_at = NOW() WHERE id = $1 AND status = 'uploaded'`, [jobId]);
    await pool.query(
      `INSERT INTO job_events (job_id, event_type, message)
       VALUES ($1, 'job_queued', 'Job was accepted by Redis/BullMQ and is waiting for a worker')`,
      [jobId],
    );
  }

  async markQueueFailed(jobId: string, message: string): Promise<void> {
    await pool.query(
      `UPDATE jobs SET status = 'failed', error_message = $2, completed_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [jobId, message],
    );
    await pool.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'queue_failed', $2)`,
      [jobId, message],
    );
  }

  /**
   * Soft-deletes a job. Returns `'deleted'` when everything is cleaned up now,
   * or `'cancelling'` when a worker is currently running it — the worker sees
   * `deleted_at` at its next progress update, stops, and removes the files.
   *
   * Never hard-deletes the row while it may be in flight, so the worker can't
   * hit foreign-key errors on its next UPDATE/INSERT.
   */
  async deleteJob(jobId: string, userCtx: UserContext): Promise<'deleted' | 'cancelling'> {
    const user = await this.getOrCreateUser(userCtx);
    const { rows } = await pool.query<Pick<Job, 'id' | 'status' | 'original_file_path' | 'file_name'>>(
      `UPDATE jobs SET deleted_at = NOW(), updated_at = NOW()
        WHERE id = $1 AND organization_id = $2 AND deleted_at IS NULL
        RETURNING id, status, original_file_path, file_name`,
      [jobId, user.organization_id],
    );
    const job = rows[0];
    if (!job) {
      throw new NotFoundError('Job', jobId);
    }
    await pool.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'job_deleted', 'Deleted by user')`,
      [jobId],
    );

    let canCleanUpNow = !ACTIVE_JOB_STATUSES.includes(job.status);

    if (!canCleanUpNow) {
      // Not running yet (waiting / delayed for retry)? Pull it off the queue.
      const bullJob = await getCsvQueue().getJob(jobId);
      if (!bullJob) {
        canCleanUpNow = true;
      } else {
        const state = await bullJob.getState();
        if (state === 'waiting' || state === 'delayed' || state === 'prioritized' || state === 'waiting-children') {
          await bullJob.remove().catch(err =>
            logger.warn('Could not remove queued job; worker will skip it', { jobId, error: String(err) }),
          );
          canCleanUpNow = true;
        }
      }
      if (canCleanUpNow) {
        await pool.query(`UPDATE jobs SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [jobId]);
      }
    }

    if (canCleanUpNow) {
      const outputs = outputPathsFor(job);
      const { rows: files } = await pool.query<{ file_path: string }>(
        'SELECT file_path FROM processed_files WHERE job_id = $1',
        [jobId],
      );
      await removeQuietly([
        job.original_file_path,
        outputs.clean.filePath,
        outputs.invalid.filePath,
        ...files.map(f => f.file_path),
      ]);
      return 'deleted';
    }
    return 'cancelling';
  }

  // ── Idempotency (uploads) ────────────────────────────────────

  /**
   * Claims an idempotency key. Returns `null` if this request now owns the key,
   * otherwise the existing record (which the caller replays or rejects).
   */
  async claimIdempotencyKey(
    key: string,
    user: ExternalUserMapping,
    requestHash: string,
  ): Promise<IdempotencyRecord | null> {
    // Expired keys may be reused.
    await pool.query('DELETE FROM idempotency_keys WHERE key = $1 AND expires_at < NOW()', [key]);

    const { rows: claimed } = await pool.query(
      `INSERT INTO idempotency_keys
         (key, organization_id, user_id, request_hash, status, response_status, response_body, expires_at)
       VALUES ($1, $2, $3, $4, 'in_progress', 0, '{}'::jsonb, NOW() + INTERVAL '24 hours')
       ON CONFLICT (key) DO NOTHING
       RETURNING key`,
      [key, user.organization_id, user.id, requestHash],
    );
    if (claimed.length > 0) return null;

    const { rows } = await pool.query<IdempotencyRecord>(
      'SELECT status, request_hash, response_status, response_body FROM idempotency_keys WHERE key = $1',
      [key],
    );
    if (!rows[0]) {
      // Deleted between our insert and select (previous owner failed) — ask the client to retry.
      throw new ConflictError('Idempotency key is being released; retry the request');
    }
    if (rows[0].request_hash !== requestHash) {
      throw new AppError(
        'Idempotency-Key was already used for a different request',
        422,
        'IDEMPOTENCY_KEY_REUSED',
      );
    }
    if (rows[0].status === 'in_progress') {
      throw new ConflictError('A request with this Idempotency-Key is still in progress');
    }
    return rows[0];
  }

  async completeIdempotencyKey(key: string, responseStatus: number, responseBody: unknown): Promise<void> {
    await pool.query(
      `UPDATE idempotency_keys SET status = 'completed', response_status = $2, response_body = $3 WHERE key = $1`,
      [key, responseStatus, JSON.stringify(responseBody)],
    );
  }

  /** The request failed — free the key so the client can retry with it. */
  async releaseIdempotencyKey(key: string): Promise<void> {
    await pool.query(`DELETE FROM idempotency_keys WHERE key = $1 AND status = 'in_progress'`, [key]);
  }
}

export const jobService = new JobService();
