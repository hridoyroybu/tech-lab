import { TestHub, type User, waitForStatus } from '../support/test-hub';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, afterEach, before, beforeEach, describe, it, mock } from 'node:test';
import type { Job as BullJob } from 'bullmq';
import { pool } from '../../src/db/pool';
import jobProcessor from '../../src/queue/job.processor';
import { getCsvQueue } from '../../src/queue/queue';
import { csvProcessor } from '../../src/services/csv-processor.service';
import { jobService } from '../../src/services/job.service';

describe('processing jobs', () => {
  let hub: TestHub;
  before(async () => { hub = await TestHub.start(); });
  after(() => hub.stop());
  beforeEach(() => getCsvQueue().obliterate({ force: true })); // no jobs left over from the test before
  afterEach(() => mock.restoreAll());

  const upload = async (user: User, text: string, fields: Record<string, string> = {}) => (await user.upload(text, { fields })).body.job.id as string;
  const filePath = async (id: string) => (await pool.query('SELECT original_file_path FROM jobs WHERE id = $1', [id])).rows[0].original_file_path as string;
  /** One attempt of the worker, without waiting for the queue. */
  const attempt = (jobId: string, number: number) =>
    jobProcessor({ data: { jobId }, attemptsMade: number - 1, opts: { attempts: 3 }, updateProgress: async () => {} } as unknown as BullJob);

  it('counts the rows and offers both result files', async () => {
    const user = hub.user();
    const id = await upload(user, 'email\na@x.io\nwrong\n', { validationRules: JSON.stringify({ emailFields: ['email'] }) });

    const job = await hub.withWorker(() => waitForStatus(user, id, 'completed'));

    assert.deepEqual([job.progress, job.total_rows, job.valid_rows, job.invalid_rows], [100, 2, 1, 1]);
    assert.match((await user.get(`/jobs/${id}/download/clean`)).text, /a@x\.io/);
    assert.match((await user.get(`/jobs/${id}/download/invalid`)).text, /wrong.*Invalid email/);
    assert.equal((await user.get(`/jobs/${id}/download/original`)).status, 400);
  });

  it('a file that can never work fails at once, with a clear reason', async () => {
    const user = hub.user();
    const id = await upload(user, 'email,email\na@x.io,b@x.io\n');

    const job = await hub.withWorker(() => waitForStatus(user, id, 'failed'));

    assert.match(job.error_message, /"email" appears twice/);
    assert.equal(job.retry_count, 0);
    assert.equal((await user.get(`/jobs/${id}/download/clean`)).status, 404);
  });

  it('a short problem is tried again, and the third failure is final', async () => {
    const user = hub.user();
    const id = await upload(user, 'id\n1\n');
    const status = async () => (await user.get(`/jobs/${id}`)).body.status;
    mock.method(csvProcessor, 'saveProcessedFiles', async () => { throw new Error('disk full'); });

    await assert.rejects(attempt(id, 1), /disk full/);
    assert.equal(await status(), 'retrying');
    await assert.rejects(attempt(id, 3), /disk full/);
    assert.equal(await status(), 'failed');
  });

  it('the same job delivered twice is only done once', async () => {
    const user = hub.user();
    const id = await upload(user, 'id\n1\n');

    await attempt(id, 1);

    assert.deepEqual(await attempt(id, 1), { skipped: 'already_completed' });
  });

  it('a job that is already finished is not shown as waiting again', async () => {
    const user = hub.user();
    const id = await upload(user, 'id\n1\n');
    await attempt(id, 1);

    await jobService.markQueued(id); // the upload request was slower than the worker

    assert.equal((await user.get(`/jobs/${id}`)).body.status, 'completed');
  });

  it('deleting a waiting job removes it and its file', async () => {
    const user = hub.user();
    const id = await upload(user, 'id\n1\n');
    const file = await filePath(id);
    assert.ok(fs.existsSync(file));

    assert.equal((await user.delete(`/jobs/${id}`)).status, 204);

    assert.equal((await user.get(`/jobs/${id}`)).status, 404);
    assert.equal(fs.existsSync(file), false);
  });

  it('deleting a running job stops the worker', async () => {
    const user = hub.user();
    const id = await upload(user, 'id\n1\n');
    const file = await filePath(id);
    let deleted: number | undefined;
    mock.method(csvProcessor, 'processJob', async (_job: unknown, onProgress: (percent: number) => Promise<void>) => {
      deleted = (await user.delete(`/jobs/${id}`)).status;
      await onProgress(50); // the worker notices it here
    });

    const status = async () => (await pool.query('SELECT status FROM jobs WHERE id = $1', [id])).rows[0].status;
    await hub.withWorker(async () => {
      for (let i = 0; i < 100 && await status() !== 'cancelled'; i++) await new Promise(r => setTimeout(r, 50));
    });

    assert.equal(deleted, 202);
    assert.equal(await status(), 'cancelled');
    assert.equal(fs.existsSync(file), false);
  });

  it('the status page says whether a worker is running', async () => {
    const health = async () => (await hub.request('GET', '/health')).body;

    assert.deepEqual([(await health()).status, (await health()).checks.worker.ok], ['degraded', false]);
    await hub.withWorker(async () => {
      for (let i = 0; i < 40 && !(await health()).checks.worker.ok; i++) await new Promise(r => setTimeout(r, 50));
      assert.equal((await health()).status, 'ok');
    });
  });
});
