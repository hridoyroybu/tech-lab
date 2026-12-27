import { TestHub } from '../support/test-hub';
import { signedHeaders } from '../support/gateway';
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';

let hub: TestHub;
before(async () => { hub = await TestHub.start(); });
after(() => hub.stop());

describe('uploading files', () => {
  it('answers right away and puts the job in the queue', async () => {
    const user = hub.user();

    const res = await user.upload('id\n1\n', { name: 'গ্রাহক.csv' });

    assert.equal(res.status, 201);
    const job = (await user.get(`/jobs/${res.body.job.id}`)).body;
    assert.deepEqual([job.status, job.file_name], ['queued', 'গ্রাহক.csv']);
    assert.deepEqual(job.events.map((e: any) => e.event_type), ['job_created', 'job_queued']);
    assert.equal(job.original_file_path, undefined, 'the place on our disk is nobody\'s business');
  });

  it('refuses what it cannot process', async () => {
    const user = hub.user();
    const status = async (...args: Parameters<typeof user.upload>) => (await user.upload(...args)).status;

    assert.equal(await status('x', { name: 'photo.png' }), 415);
    assert.equal(await status('x'.repeat(1_000_001)), 413);
    assert.equal(await status('id\n1', { fields: { processingType: 'magic' } }), 400);
    assert.equal(await status('id\n1', { fields: { validationRules: '[1]' } }), 400);
    assert.equal(await status('id\n1', { headers: { 'idempotency-key': 'short' } }), 400);
    assert.equal((await user.get('/jobs')).body.pagination.total, 0);
  });

  it('sending the same upload twice creates one job', async () => {
    const user = hub.user();
    const headers = { 'idempotency-key': 'upload-0001' };

    const first = await user.upload('id\n1\n', { headers });
    const again = await user.upload('id\n1\n', { headers });

    assert.deepEqual([again.status, again.headers.get('idempotent-replayed')], [201, 'true']);
    assert.deepEqual(again.body, first.body);
    assert.equal((await user.get('/jobs')).body.pagination.total, 1);
    const other = await user.upload('id\n2\n', { headers });
    assert.deepEqual([other.status, other.body.error?.code ?? other.body.code], [422, 'IDEMPOTENCY_KEY_REUSED']);
  });
});

describe('who can see what', () => {
  it("nobody can see, download or delete someone else's job", async () => {
    const id = (await hub.user('ada').upload('id\n1\n')).body.job.id;
    const eve = hub.user('eve');

    assert.equal((await eve.get(`/jobs/${id}`)).status, 404);
    assert.equal((await eve.get(`/jobs/${id}/download/clean`)).status, 404);
    assert.equal((await eve.delete(`/jobs/${id}`)).status, 404);
    assert.equal((await eve.get('/jobs')).body.pagination.total, 0);
    assert.equal((await hub.user('ada').get(`/jobs/${id}`)).status, 200);
  });

  it('a request only works once, and only through the gateway', async () => {
    const headers = signedHeaders({ path: '/jobs' });
    assert.equal((await hub.request('GET', '/jobs', headers)).status, 200);
    assert.equal((await hub.request('GET', '/jobs', headers)).status, 403);
    assert.equal((await hub.request('GET', '/jobs')).status, 403);
  });

  it('shows jobs in pages, newest first', async () => {
    const user = hub.user();
    for (const name of ['a.csv', 'b.csv', 'c.csv']) await user.upload('id\n1\n', { name });

    const { data, pagination } = (await user.get('/jobs?limit=2&offset=2')).body;

    assert.deepEqual(data.map((j: any) => j.file_name), ['a.csv']);
    assert.deepEqual(pagination, { page: 2, limit: 2, total: 3, totalPages: 2 });
  });

  it('answers 404 for an id that does not exist or is not an id', async () => {
    assert.equal((await hub.user().get('/jobs/not-an-id')).status, 404);
    assert.equal((await hub.user().get('/jobs/00000000-0000-4000-8000-000000000000')).status, 404);
  });
});
