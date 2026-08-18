import { Router, Request, Response } from 'express';
import { uploadMiddleware, calculateChecksum } from '../services/file-storage.service';
import { jobService } from '../services/job.service';
import { getUserContext } from '../middleware/request-context';
import { ValidationError } from '../lib/errors';
import fs from 'fs';

const router = Router();

router.post('/upload', uploadMiddleware.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    throw new ValidationError('No file uploaded');
  }

  const userCtx = getUserContext(res);
  const processingType = req.body.processingType || 'validation';
  
  let validationRules = {};
  if (req.body.validationRules) {
    try {
      validationRules = JSON.parse(req.body.validationRules);
    } catch (e) {
      // Just clean up the uploaded file if json is invalid
      fs.unlinkSync(req.file.path);
      throw new ValidationError('Invalid validationRules JSON');
    }
  }

  try {
    const checksum = await calculateChecksum(req.file.path);
    
    const fileDetails = {
      fileName: req.file.originalname,
      filePath: req.file.path,
      fileSize: req.file.size,
      checksum,
    };

    const job = await jobService.createJob(userCtx, fileDetails, processingType, validationRules);

    // Enqueue the job to BullMQ
    const { csvQueue } = await import('../queue/queue');
    try {
      await csvQueue.add('process-csv', { jobId: job.id }, {
        jobId: job.id // Use our DB Job ID as the BullMQ Job ID for easy tracking
      });
      await jobService.markQueued(job.id);
    } catch (queueError) {
      await jobService.markQueueFailed(
        job.id,
        queueError instanceof Error ? queueError.message : 'Failed to enqueue CSV job'
      );
      throw queueError;
    }

    res.status(201).json({
      message: 'Job created and enqueued successfully',
      job: {
        id: job.id,
        status: 'queued',
      }
    });
  } catch (error) {
    // Clean up file if job creation failed
    if (fs.existsSync(req.file.path)) {
      fs.unlinkSync(req.file.path);
    }
    throw error;
  }
});

router.get('/', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const limit = parseInt(req.query.limit as string) || 10;
  const offset = parseInt(req.query.offset as string) || 0;

  const result = await jobService.getJobs(userCtx, limit, offset);
  res.json(result);
});

router.get('/:id', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const job = await jobService.getJobById(req.params.id, userCtx);
  res.json(job);
});

router.delete('/:id', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  await jobService.deleteJob(req.params.id, userCtx);
  res.status(204).send();
});

router.get('/:id/download/:type', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const { id, type } = req.params;

  // Validate type
  if (type !== 'clean' && type !== 'invalid') {
    throw new ValidationError('Invalid download type. Must be clean or invalid.');
  }

  // Ensure user owns job
  await jobService.getJobById(id, userCtx);

  // Get file path from DB
  const { pool } = await import('../db/pool');
  const { rows } = await pool.query(
    'SELECT file_path, file_name FROM processed_files WHERE job_id = $1 AND file_type = $2',
    [id, type]
  );

  if (rows.length === 0) {
    throw new ValidationError(`No ${type} file found for this job.`);
  }

  const fileInfo = rows[0];

  if (!fs.existsSync(fileInfo.file_path)) {
    throw new ValidationError('File no longer exists on disk.');
  }

  res.download(fileInfo.file_path, fileInfo.file_name);
});

export { router as jobsRouter };
