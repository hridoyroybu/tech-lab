import { Router, Request, Response } from 'express';
import { Queue, Worker, Job } from 'bullmq';
import { logger } from '../lib/logger';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const randomBetween = (min: number, max: number) => Math.floor(Math.random() * (max - min + 1)) + min;

const u = new URL(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
const connection = {
  host: u.hostname,
  port: Number(u.port) || 6379,
  maxRetriesPerRequest: null as null,
};

const JOB_QUEUE_NAME = 'techlab-jobs';

// Producer side — used by /add and inspection endpoints to enqueue/list jobs.
const queue = new Queue(JOB_QUEUE_NAME, { connection });

// Consumer side — BullMQ spawns a Worker that pulls jobs off the same Redis
// queue. concurrency: 3 means up to three jobs run in parallel per process.
// Each `case` simulates a different real-world workload (email, report,
// thumbnail, transient failure, dead-letter) so the UI can demonstrate
// retries, backoff, and the failed-jobs queue.
const worker = new Worker(
  JOB_QUEUE_NAME,
  async (job: Job) => {
    switch (job.name) {
      case 'email': {
        await sleep(randomBetween(1500, 2500));
        return {
          sent: true,
          recipient: job.data.recipient ?? 'user@example.com',
          messageId: `msg_${Date.now()}`,
        };
      }
      case 'report': {
        await sleep(randomBetween(3000, 5000));
        return {
          reportId: `rpt_${Date.now()}`,
          pages: randomBetween(5, 20),
          format: job.data.format ?? 'PDF',
        };
      }
      case 'image-resize': {
        await sleep(randomBetween(800, 1800));
        return { originalSize: '4.2MB', resizedSize: '320KB', dimensions: '800x600' };
      }
      case 'fail-once': {
        // Demonstrates retry+backoff: throws on the first attempt only, so the
        // job is requeued and then succeeds on attempt #2.
        if (job.attemptsMade === 0) throw new Error('Simulated transient failure — will retry');
        await sleep(1000);
        return { recovered: true, attempts: job.attemptsMade + 1 };
      }
      case 'always-fail': {
        // Exhausts all 3 attempts → moves to the "failed" set, modeling a
        // dead-letter queue you'd inspect / manually retry from /jobs/:id/retry.
        throw new Error('This job always fails — ends up in failed queue');
      }
      default:
        throw new Error(`Unknown job type: ${job.name}`);
    }
  },
  { connection, concurrency: 3 },
);

worker.on('completed', (job) => logger.info(`[MQ] Job ${job.id} (${job.name}) completed`));
worker.on('failed', (job, err) => logger.info(`[MQ] Job ${job?.id} (${job?.name}) failed: ${err.message}`));

// Sample data per job type
const sampleData: Record<string, Record<string, unknown>> = {
  email: {
    recipient: 'user@example.com',
    subject: 'Your weekly digest is ready',
    template: 'weekly-digest',
  },
  report: {
    format: 'PDF',
    dateRange: 'last-30-days',
    sections: ['revenue', 'traffic', 'conversions'],
  },
  'image-resize': {
    filename: 'hero-photo-2024.jpg',
    targetWidth: 800,
    targetHeight: 600,
    quality: 85,
  },
  'fail-once': {
    description: 'Will fail on first attempt, succeed on retry',
  },
  'always-fail': {
    description: 'Designed to always fail — demonstrates dead-letter queue',
  },
};

export const mqRouter = Router();

/**
 * Enqueue a job. `priority` and `delay` are forwarded to BullMQ; every job
 * gets 3 attempts with exponential backoff starting at 1s (1s → 2s → 4s),
 * which is the standard pattern for surviving transient downstream failures
 * without hammering them.
 */
mqRouter.post('/add', async (req: Request, res: Response) => {
  const { type, priority, delay } = req.body as {
    type: string;
    priority?: number;
    delay?: number;
  };

  if (!type) {
    res.status(400).json({ error: 'type is required' });
    return;
  }

  const validTypes = ['email', 'report', 'image-resize', 'fail-once', 'always-fail'];
  if (!validTypes.includes(type)) {
    res.status(400).json({ error: `Invalid type. Must be one of: ${validTypes.join(', ')}` });
    return;
  }

  const job = await queue.add(
    type,
    { ...sampleData[type], addedAt: new Date().toISOString() },
    {
      priority,
      delay,
      attempts: 3,
      backoff: { type: 'exponential', delay: 1000 },
    },
  );

  res.json({ jobId: job.id, name: job.name, addedAt: new Date().toISOString() });
});

/** Snapshot the 20 most recent jobs in each lifecycle state, sorted newest first for the UI. */
mqRouter.get('/jobs', async (_req: Request, res: Response) => {
  const [waiting, active, completed, failed, delayed] = await Promise.all([
    queue.getJobs(['waiting'], 0, 20),
    queue.getJobs(['active'], 0, 20),
    queue.getJobs(['completed'], 0, 20),
    queue.getJobs(['failed'], 0, 20),
    queue.getJobs(['delayed'], 0, 20),
  ]);

  const mapJob = (job: Job, state: string) => ({
    id: job.id,
    name: job.name,
    state,
    data: job.data,
    returnValue: job.returnvalue,
    failedReason: job.failedReason,
    attemptsMade: job.attemptsMade,
    timestamp: job.timestamp,
    processedOn: job.processedOn,
    finishedOn: job.finishedOn,
    delay: job.opts?.delay,
    priority: job.opts?.priority,
  });

  const all = [
    ...waiting.map(j => mapJob(j, 'waiting')),
    ...active.map(j => mapJob(j, 'active')),
    ...completed.map(j => mapJob(j, 'completed')),
    ...failed.map(j => mapJob(j, 'failed')),
    ...delayed.map(j => mapJob(j, 'delayed')),
  ];

  all.sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0));

  res.json(all.slice(0, 30));
});

// GET /stats
mqRouter.get('/stats', async (_req: Request, res: Response) => {
  const counts = await queue.getJobCounts('waiting', 'active', 'completed', 'failed', 'delayed');
  res.json(counts);
});

/** Manually re-queue a job from the failed set. Only valid when state==='failed'. */
mqRouter.post('/jobs/:id/retry', async (req: Request, res: Response) => {
  const job = await queue.getJob(req.params['id']);
  if (!job) {
    res.status(404).json({ error: 'Job not found' });
    return;
  }
  const state = await job.getState();
  if (state !== 'failed') {
    res.status(400).json({ error: `Cannot retry — job is currently '${state}'. Only failed jobs can be retried.` });
    return;
  }
  await job.retry('failed');
  const updated = await queue.getJob(req.params['id']);
  const updatedState = await updated?.getState();
  res.json({ id: updated?.id, name: updated?.name, state: updatedState });
});

/** Nuke every job and the queue's Redis keys. force:true skips the "no active jobs" safety check. */
mqRouter.delete('/jobs/clear', async (_req: Request, res: Response) => {
  await queue.obliterate({ force: true });
  res.json({ cleared: true });
});
