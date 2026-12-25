import { Job as BullJob, UnrecoverableError } from 'bullmq';
import { CsvError } from 'csv-parse';
import { BadHeaderError, csvProcessor, InputFileMissingError, outputPathsFor, removeQuietly } from '../services/csv-processor.service';
import { pool } from '../db/pool';
import { logger } from '../lib/logger';
import { Job } from '../types';

/** Thrown from the progress hook when the job was deleted while running. */
class JobCancelledError extends Error {
  constructor() {
    super('Job was deleted while processing');
    this.name = 'JobCancelledError';
  }
}

async function addEvent(jobId: string, type: string, message: string, metadata: Record<string, unknown> = {}) {
  await pool.query(
    `INSERT INTO job_events (job_id, event_type, message, metadata) VALUES ($1, $2, $3, $4)`,
    [jobId, type, message, JSON.stringify(metadata)],
  );
}

/**
 * BullMQ processor for one CSV job.
 *
 * Safe to run more than once for the same job (BullMQ retries, stalled-job
 * recovery after a worker crash):
 * - already completed or deleted jobs are skipped;
 * - result files are written to temp files and renamed, and their DB rows are
 *   upserted, so a re-run replaces rather than duplicates.
 *
 * Status reflects what will happen next: a failed attempt that BullMQ will
 * retry is `retrying`; only the final attempt (or a non-retryable error) is
 * `failed`.
 *
 * Uses short pool queries instead of holding one connection for the whole
 * job, so long files don't starve the pool.
 */
export default async function jobProcessor(bullJob: BullJob): Promise<unknown> {
  const jobId: string = bullJob.data.jobId;
  const attempt = bullJob.attemptsMade + 1;
  const maxAttempts = bullJob.opts.attempts ?? 1;

  const { rows } = await pool.query<Job>('SELECT * FROM jobs WHERE id = $1', [jobId]);
  const job = rows[0];
  if (!job) {
    logger.warn('Job row not found; skipping', { jobId });
    return { skipped: 'not_found' };
  }
  if (job.deleted_at) {
    logger.info('Job was deleted before processing; skipping', { jobId });
    return { skipped: 'deleted' };
  }
  if (job.status === 'completed') {
    logger.info('Job already completed; skipping duplicate delivery', { jobId });
    return { skipped: 'already_completed' };
  }

  logger.info('Processing job', { jobId, attempt, maxAttempts });
  const startedAt = Date.now();

  await pool.query(
    `UPDATE jobs
        SET status = 'processing', progress = 0, error_message = NULL,
            retry_count = $2, started_at = COALESCE(started_at, NOW()), updated_at = NOW()
      WHERE id = $1`,
    [jobId, attempt - 1],
  );
  await addEvent(jobId, 'processing_started', `Worker picked up job (attempt ${attempt}/${maxAttempts})`, { attempt });

  try {
    const result = await csvProcessor.processJob(job, async (progress) => {
      await bullJob.updateProgress(progress);
      const update = await pool.query<{ deleted_at: Date | null }>(
        `UPDATE jobs SET progress = $1, updated_at = NOW() WHERE id = $2 RETURNING deleted_at`,
        [progress, jobId],
      );
      if (update.rows[0]?.deleted_at) throw new JobCancelledError();
    });

    await pool.query(`UPDATE jobs SET status = 'generating_result', updated_at = NOW() WHERE id = $1`, [jobId]);
    await csvProcessor.saveProcessedFiles(jobId, result.outputs);

    // Complete only if the job wasn't deleted after the last progress check.
    // Row locks serialise this with deleteJob's soft-delete UPDATE: if the
    // delete wins, nothing is updated here and we clean up as a cancel; if
    // this wins, deleteJob sees 'completed' and removes the files itself.
    const completed = await pool.query(
      `UPDATE jobs SET
          status = 'completed', progress = 100,
          total_rows = $1, processed_rows = $2, valid_rows = $3, invalid_rows = $4,
          processing_time_ms = $5, completed_at = NOW(), updated_at = NOW()
        WHERE id = $6 AND deleted_at IS NULL`,
      [result.totalRows, result.processedRows, result.validRows, result.invalidRows, Date.now() - startedAt, jobId],
    );
    if (completed.rowCount === 0) throw new JobCancelledError();
    await addEvent(jobId, 'job_completed', 'Processing finished successfully', {
      attempt,
      totalRows: result.totalRows,
      validRows: result.validRows,
      invalidRows: result.invalidRows,
    });

    return {
      totalRows: result.totalRows,
      validRows: result.validRows,
      invalidRows: result.invalidRows,
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);

    if (error instanceof JobCancelledError) {
      logger.info('Job cancelled by delete; cleaning up', { jobId });
      const outputs = outputPathsFor(job);
      await removeQuietly([job.original_file_path, outputs.clean.filePath, outputs.invalid.filePath]);
      await pool.query(`UPDATE jobs SET status = 'cancelled', updated_at = NOW() WHERE id = $1`, [jobId]);
      await addEvent(jobId, 'job_cancelled', 'Stopped because the job was deleted', { attempt });
      return { cancelled: true };
    }

    // Bad input will fail the same way every time — don't burn retries on it.
    const retryable = !(error instanceof CsvError || error instanceof BadHeaderError || error instanceof InputFileMissingError);
    const willRetry = retryable && attempt < maxAttempts;

    if (willRetry) {
      logger.warn('Job attempt failed; will retry', { jobId, attempt, maxAttempts, error: message });
      await pool.query(
        `UPDATE jobs SET status = 'retrying', error_message = $1, updated_at = NOW() WHERE id = $2`,
        [message, jobId],
      );
      await addEvent(jobId, 'job_retry_scheduled', `Attempt ${attempt} failed: ${message}`, { attempt, maxAttempts });
      throw error; // BullMQ schedules the next attempt with backoff
    }

    logger.error('Job failed permanently', { jobId, attempt, error: message });
    await pool.query(
      `UPDATE jobs SET status = 'failed', error_message = $1, completed_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [message, jobId],
    );
    await addEvent(jobId, 'job_failed', message, { attempt, retryable });

    // UnrecoverableError tells BullMQ to stop retrying immediately.
    throw retryable ? error : new UnrecoverableError(message);
  }
}
