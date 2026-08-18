import { pool } from '../db/pool';
import { Job, JobStatus, ProcessingType, ExternalUserMapping } from '../types';
import { UserContext } from '../middleware/request-context';
import { NotFoundError } from '../lib/errors';

export class JobService {
  /**
   * Auto-provisions an organization and user mapping if the user doesn't exist yet.
   */
  async getOrCreateUser(userCtx: UserContext): Promise<ExternalUserMapping> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      // Check if user mapping exists
      const { rows: userRows } = await client.query(
        'SELECT * FROM external_user_mapping WHERE external_id = $1',
        [userCtx.userId]
      );

      if (userRows.length > 0) {
        await client.query('COMMIT');
        return userRows[0];
      }

      // User doesn't exist, auto-provision Org and User
      const orgName = `${userCtx.email.split('@')[0]}'s Organization`;
      const orgSlug = `${userCtx.email.split('@')[0]}-${Date.now()}`;

      const { rows: orgRows } = await client.query(
        `INSERT INTO organizations (name, slug) 
         VALUES ($1, $2) RETURNING *`,
        [orgName, orgSlug]
      );
      const orgId = orgRows[0].id;

      const { rows: newUserRows } = await client.query(
        `INSERT INTO external_user_mapping (external_id, email, role, organization_id)
         VALUES ($1, $2, 'owner', $3) RETURNING *`,
        [userCtx.userId, userCtx.email, orgId]
      );

      await client.query('COMMIT');
      return newUserRows[0];
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Creates a new job record.
   */
  async createJob(
    userCtx: UserContext,
    fileDetails: { fileName: string; filePath: string; fileSize: number; checksum: string },
    processingType: ProcessingType,
    validationRules: Record<string, unknown>
  ): Promise<Job> {
    const user = await this.getOrCreateUser(userCtx);

    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      const { rows: jobRows } = await client.query(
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
          JSON.stringify(validationRules)
        ]
      );

      const job = jobRows[0];

      // Record uploaded file
      await client.query(
        `INSERT INTO uploaded_files (job_id, organization_id, file_name, file_path, file_size, checksum)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [
          job.id,
          user.organization_id,
          fileDetails.fileName,
          fileDetails.filePath,
          fileDetails.fileSize,
          fileDetails.checksum
        ]
      );

      // Record event
      await client.query(
        `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'job_created', 'Job created and file uploaded')`,
        [job.id]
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
    
    // In Phase 2 we only filter by organization_id to keep it simple, but in real app
    // we might have more complex filtering
    const { rows } = await clientQuery(
      `SELECT id, file_name, processing_type, status, progress, created_at
       FROM jobs 
       WHERE organization_id = $1 
       ORDER BY created_at DESC
       LIMIT $2 OFFSET $3`,
       [user.organization_id, limit, offset]
    );

    const { rows: countRows } = await clientQuery(
      `SELECT COUNT(*) FROM jobs WHERE organization_id = $1`,
      [user.organization_id]
    );

    const total = parseInt(countRows[0].count, 10);

    return {
      data: rows,
      pagination: {
        page: Math.floor(offset / limit) + 1,
        limit,
        total,
        totalPages: Math.ceil(total / limit)
      }
    };
  }

  async getJobById(jobId: string, userCtx: UserContext): Promise<Job> {
    const user = await this.getOrCreateUser(userCtx);
    const { rows } = await clientQuery(
      `SELECT * FROM jobs WHERE id = $1 AND organization_id = $2`,
      [jobId, user.organization_id]
    );

    if (rows.length === 0) {
      throw new NotFoundError('Job', jobId);
    }

    const job = rows[0];

    const { rows: eventRows } = await clientQuery(
      `SELECT id, event_type, message, metadata, created_at
       FROM job_events
       WHERE job_id = $1
       ORDER BY created_at ASC`,
      [jobId]
    );

    const { rows: fileRows } = await clientQuery(
      `SELECT id, file_type, file_name, file_size, created_at
       FROM processed_files
       WHERE job_id = $1
       ORDER BY created_at ASC`,
      [jobId]
    );

    return {
      ...job,
      events: eventRows,
      processed_files: fileRows,
    };
  }

  async markQueued(jobId: string): Promise<void> {
    await clientQuery(
      `UPDATE jobs SET status = 'queued', updated_at = NOW() WHERE id = $1`,
      [jobId]
    );
    await clientQuery(
      `INSERT INTO job_events (job_id, event_type, message)
       VALUES ($1, 'job_queued', 'Job was accepted by Redis/BullMQ and is waiting for a worker')`,
      [jobId]
    );
  }

  async markQueueFailed(jobId: string, message: string): Promise<void> {
    await clientQuery(
      `UPDATE jobs
       SET status = 'failed', error_message = $2, completed_at = NOW(), updated_at = NOW()
       WHERE id = $1`,
      [jobId, message]
    );
    await clientQuery(
      `INSERT INTO job_events (job_id, event_type, message)
       VALUES ($1, 'queue_failed', $2)`,
      [jobId, message]
    );
  }

  async deleteJob(jobId: string, userCtx: UserContext): Promise<void> {
    const user = await this.getOrCreateUser(userCtx);
    const { rowCount } = await clientQuery(
      `DELETE FROM jobs WHERE id = $1 AND organization_id = $2`,
      [jobId, user.organization_id]
    );

    if (rowCount === 0) {
      throw new NotFoundError('Job', jobId);
    }
  }
}

// Helper function for simple queries to avoid repeating connect/release
async function clientQuery(text: string, params?: any[]) {
  const client = await pool.connect();
  try {
    return await client.query(text, params);
  } finally {
    client.release();
  }
}

export const jobService = new JobService();
