import { Router, Request, Response } from 'express';
import crypto from 'crypto';
import fs from 'fs';
import { uploadMiddleware, calculateChecksum } from '../services/file-storage.service';
import { jobService, JOBS_PAGE_MAX } from '../services/job.service';
import { removeQuietly } from '../services/csv-processor.service';
import { getUserContext } from '../middleware/request-context';
import { NotFoundError, ValidationError } from '../lib/errors';
import { PROCESSING_TYPES, ProcessingType } from '../types';
import { logger } from '../lib/logger';
import { getCsvQueue } from '../queue/queue';

const router = Router();

const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{8,100}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Job ids are UUIDs. Anything else can't be a job: answer 404 here instead of
// letting PostgreSQL reject the value (which surfaced as a 500).
router.param('id', (_req, _res, next, id: string) => {
  next(UUID_RE.test(id) ? undefined : new NotFoundError('Job', id));
});

/** Parse an integer query param, falling back to `fallback` and clamping into [min, max]. */
function intParam(value: unknown, fallback: number, min: number, max: number): number {
  const parsed = typeof value === 'string' ? parseInt(value, 10) : NaN;
  if (Number.isNaN(parsed)) return fallback;
  return Math.min(Math.max(parsed, min), max);
}

/**
 * POST /jobs/upload — multipart: file, processingType, validationRules (JSON).
 *
 * Optional `Idempotency-Key` header (8–100 chars of [A-Za-z0-9_-]). Retrying
 * with the same key and the same file/options returns the original response
 * instead of creating a second job (header `Idempotent-Replayed: true`).
 * Same key with a different request → 422; while the first is in flight → 409.
 */
router.post('/upload', uploadMiddleware.single('file'), async (req: Request, res: Response) => {
  if (!req.file) {
    throw new ValidationError('No file uploaded');
  }
  const uploadedPath = req.file.path;
  let idempotencyKey: string | null = null;
  let keyOwned = false;
  let enqueued = false; // after this point the worker owns the uploaded file

  try {
    const processingType = (req.body.processingType || 'validation') as ProcessingType;
    if (!PROCESSING_TYPES.includes(processingType)) {
      throw new ValidationError(`processingType must be one of: ${PROCESSING_TYPES.join(', ')}`);
    }

    let validationRules: Record<string, unknown> = {};
    if (req.body.validationRules) {
      try {
        const parsed = JSON.parse(req.body.validationRules);
        if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
        validationRules = parsed;
      } catch {
        throw new ValidationError('validationRules must be a JSON object');
      }
    }

    const rawKey = req.headers['idempotency-key'];
    if (typeof rawKey === 'string' && rawKey.length > 0) {
      if (!IDEMPOTENCY_KEY_RE.test(rawKey)) {
        throw new ValidationError('Idempotency-Key must be 8–100 characters of A-Z, a-z, 0-9, _ or -');
      }
      idempotencyKey = rawKey;
    }

    const userCtx = getUserContext(res);
    const user = await jobService.getOrCreateUser(userCtx);
    const checksum = await calculateChecksum(uploadedPath);

    // Keys are scoped per user so two users can't collide or probe each other.
    const scopedKey = idempotencyKey ? `upload:${user.id}:${idempotencyKey}` : null;
    if (scopedKey) {
      const requestHash = crypto
        .createHash('sha256')
        .update(JSON.stringify([checksum, req.file.originalname, processingType, validationRules]))
        .digest('hex');
      const previous = await jobService.claimIdempotencyKey(scopedKey, user, requestHash);
      if (previous) {
        await removeQuietly([uploadedPath]); // duplicate upload — we don't need this copy
        res.setHeader('Idempotent-Replayed', 'true');
        res.status(previous.response_status).json(previous.response_body);
        return;
      }
      keyOwned = true;
    }

    const job = await jobService.createJob(
      user,
      { fileName: req.file.originalname, filePath: uploadedPath, fileSize: req.file.size, checksum },
      processingType,
      validationRules,
    );

    try {
      // DB job id doubles as the BullMQ job id: enqueueing the same id twice is a no-op.
      await getCsvQueue().add('process-csv', { jobId: job.id }, { jobId: job.id });
      enqueued = true;
      await jobService.markQueued(job.id);
    } catch (queueError) {
      await jobService.markQueueFailed(
        job.id,
        queueError instanceof Error ? queueError.message : 'Failed to enqueue CSV job',
      );
      throw queueError;
    }

    const body = {
      message: 'Job created and enqueued successfully',
      job: { id: job.id, status: 'queued' },
    };
    if (scopedKey) {
      // The job exists and is queued — never fail the request now. Worst case
      // the key stays in_progress until it expires.
      await jobService.completeIdempotencyKey(scopedKey, 201, body).catch(err =>
        logger.warn('Could not store idempotent response', { jobId: job.id, error: String(err) }),
      );
    }
    res.status(201).json(body);
  } catch (error) {
    if (keyOwned && idempotencyKey && !enqueued) {
      const user = await jobService.getOrCreateUser(getUserContext(res)).catch(() => null);
      if (user) await jobService.releaseIdempotencyKey(`upload:${user.id}:${idempotencyKey}`).catch(() => undefined);
    }
    if (!enqueued) {
      // Nothing will process this upload — don't leave it on disk.
      await removeQuietly([uploadedPath]);
    }
    throw error;
  }
});

router.get('/', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const limit = intParam(req.query.limit, 10, 1, JOBS_PAGE_MAX);
  const offset = intParam(req.query.offset, 0, 0, 1_000_000);

  const result = await jobService.getJobs(userCtx, limit, offset);
  res.json(result);
});

router.get('/:id', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const job = await jobService.getJobById(req.params.id, userCtx);
  res.json(job);
});

/**
 * DELETE /jobs/:id
 * 204 — deleted and cleaned up now.
 * 202 — the job is running; the worker stops at its next progress tick and
 *       cleans up. It disappears from listings immediately either way.
 */
router.delete('/:id', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const outcome = await jobService.deleteJob(req.params.id, userCtx);
  if (outcome === 'cancelling') {
    res.status(202).json({ status: 'cancelling' });
    return;
  }
  res.status(204).send();
});

router.get('/:id/download/:type', async (req: Request, res: Response) => {
  const userCtx = getUserContext(res);
  const { id, type } = req.params;

  if (type !== 'clean' && type !== 'invalid') {
    throw new ValidationError('Invalid download type. Must be clean or invalid.');
  }

  const fileInfo = await jobService.getProcessedFile(id, type, userCtx);
  if (!fileInfo || !fs.existsSync(fileInfo.file_path)) {
    throw new NotFoundError(`${type} result file for job`, id);
  }

  res.download(fileInfo.file_path, fileInfo.file_name);
});

export { router as jobsRouter };
