import { Job } from 'bullmq';
import { csvProcessor } from '../services/csv-processor.service';
import { pool } from '../db/pool';
import { logger } from '../lib/logger';
import path from 'path';

export default async function jobProcessor(bullJob: Job): Promise<any> {
  const jobId = bullJob.data.jobId;
  logger.info(`Starting processing for DB Job ${jobId}`);

  const client = await pool.connect();
  try {
    // Mark job as processing
    await client.query(
      `UPDATE jobs SET status = 'processing', started_at = NOW(), updated_at = NOW() WHERE id = $1`,
      [jobId]
    );
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'processing_started', 'Worker picked up job')`,
      [jobId]
    );

    // Get Original File path
    const { rows } = await client.query('SELECT original_file_path FROM jobs WHERE id = $1', [jobId]);
    if (rows.length === 0) throw new Error('Job not found in DB');
    const inputFilePath = rows[0].original_file_path;
    const baseName = path.basename(inputFilePath, path.extname(inputFilePath));

    // Process the file
    const result = await csvProcessor.processJob(jobId, async (progress) => {
      // Update progress in BullMQ and DB
      await bullJob.updateProgress(progress);
      await client.query(`UPDATE jobs SET progress = $1, updated_at = NOW() WHERE id = $2`, [progress, jobId]);
    });

    // Mark as generating result
    await client.query(`UPDATE jobs SET status = 'generating_result', updated_at = NOW() WHERE id = $1`, [jobId]);

    // Save processed file records
    await csvProcessor.saveProcessedFiles(jobId, baseName, result.validRows, result.invalidRows);

    // Complete Job
    await client.query(
      `UPDATE jobs SET 
        status = 'completed', 
        progress = 100, 
        total_rows = $1, 
        processed_rows = $2, 
        valid_rows = $3, 
        invalid_rows = $4,
        completed_at = NOW(),
        updated_at = NOW()
       WHERE id = $5`,
      [result.totalRows, result.processedRows, result.validRows, result.invalidRows, jobId]
    );
    
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'job_completed', 'Processing finished successfully')`,
      [jobId]
    );

    return result;

  } catch (error: any) {
    logger.error(`Job ${jobId} failed: ${error.message}`);
    
    // Mark job as failed
    await client.query(
      `UPDATE jobs SET status = 'failed', error_message = $1, completed_at = NOW(), updated_at = NOW() WHERE id = $2`,
      [error.message, jobId]
    );
    
    await client.query(
      `INSERT INTO job_events (job_id, event_type, message) VALUES ($1, 'job_failed', $2)`,
      [jobId, error.message]
    );

    throw error; // Re-throw so BullMQ knows it failed
  } finally {
    client.release();
  }
}
