import { api } from '../support/app';
import { requireStack } from '../../../test-support/stack';
import assert from 'node:assert/strict';
import { before, describe, it } from 'node:test';

describe('message queue lab', () => {
  let http: ReturnType<typeof api>;

  before(async () => {
    await requireStack();
    const { mqRouter } = await import('../../src/routes/mq.routes'); // starts its worker straight away
    http = api({ '/mq': mqRouter });
    await http.delete('/mq/jobs/clear');
  });

  const add = async (type: string, options: object = {}) => (await http.post('/mq/add').send({ type, ...options })).body.jobId;

  /** Waits until the job reaches this state. */
  async function reaches(id: string, state: string) {
    for (let i = 0; i < 100; i++) {
      const job = (await http.get('/mq/jobs')).body.find((j: { id: string }) => j.id === id);
      if (job?.state === state) return job;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error(`job ${id} did not become ${state} within 10 seconds`);
  }

  it('does the work in the background and keeps the result', async () => {
    const job = await reaches(await add('image-resize'), 'completed');
    assert.equal(job.returnValue.resizedSize, '320KB');
  });

  it('tries again after a short problem', async () => {
    const job = await reaches(await add('fail-once'), 'completed');
    assert.equal(job.returnValue.recovered, true);
  });

  it('gives up after three tries, and a failed job can be sent again', async () => {
    const id = await add('always-fail');
    assert.equal((await reaches(id, 'failed')).attemptsMade, 3);
    assert.equal((await http.post(`/mq/jobs/${id}/retry`)).status, 200);
  });

  it('a delayed job waits, and cannot be sent again before it failed', async () => {
    const id = await add('email', { delay: 60_000 });
    await reaches(id, 'delayed');
    assert.equal((await http.post(`/mq/jobs/${id}/retry`)).status, 400);
  });

  it('refuses unknown job types and unknown jobs', async () => {
    assert.equal((await http.post('/mq/add').send({ type: 'coffee' })).status, 400);
    assert.equal((await http.post('/mq/add').send({})).status, 400);
    assert.equal((await http.post('/mq/jobs/999999/retry')).status, 404);
  });
});
