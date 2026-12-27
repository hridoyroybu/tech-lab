// AWS is never called: its clients are replaced, so these tests cost nothing.
import { api, USER } from '../support/app';
import assert from 'node:assert/strict';
import { afterEach, describe, it, mock } from 'node:test';
import { S3Client } from '@aws-sdk/client-s3';
import axios from 'axios';
import * as dynamo from '../../src/lib/dynamodb';
import { dynamodbRouter } from '../../src/routes/dynamodb.routes';
import { lambdaRouter } from '../../src/routes/lambda.routes';
import { s3Router } from '../../src/routes/s3.routes';

const http = api({ '/s3': s3Router, '/dynamodb': dynamodbRouter, '/lambda': lambdaRouter });
afterEach(() => mock.restoreAll());

describe('AWS is out of reach for tests', () => {
  it('a call without a fake is stopped before it leaves this computer', async () => {
    await assert.rejects(axios.get('https://dynamodb.eu-north-1.amazonaws.com'), /Tests may not use the internet/);

    const note = JSON.stringify({ itemId: '1', title: 'Note', addedBy: 'me' });
    const res = await http.post('/lambda/invoke').set('x-id-token', 'id-token').send({ body: note });
    assert.equal(res.status, 502);
    assert.match(res.body.detail, /Tests may not use the internet/);
  });
});

describe('S3 lab', () => {
  it('stores the file under uploads/ with a safe name and who sent it', async () => {
    const send = mock.method(S3Client.prototype, 'send', async () => ({}));

    const res = await http.post('/s3/upload').attach('file', Buffer.from('hello'), 'my report (1).txt');

    assert.equal(res.status, 201);
    assert.match(res.body.key, /^uploads\/\d+-my_report__1_\.txt$/);
    const { input } = send.mock.calls[0]!.arguments[0] as unknown as { input: { Bucket: string; Key: string; Metadata: Record<string, string> } };
    assert.deepEqual([input.Bucket, input.Key], ['test-bucket', res.body.key]);
    assert.equal(input.Metadata['uploadedBy'], USER.email);
  });

  it('refuses a request without a file', async () => {
    assert.equal((await http.post('/s3/upload')).status, 400);
  });
});

describe('DynamoDB lab', () => {
  /** Replaces the table. Returns the commands that were sent to it. */
  function fakeTable(answer: object = {}) {
    const sent: { name: string; input: any }[] = [];
    mock.method(dynamo, 'getDocClient', () => ({
      send: async (command: { input: unknown }) => { sent.push({ name: command.constructor.name, input: command.input }); return answer; },
    }));
    return sent;
  }

  it('saves an item with who added it', async () => {
    const sent = fakeTable();

    const res = await http.post('/dynamodb/item').send({ itemId: ' 7 ', title: ' Note ' });

    assert.equal(res.status, 201);
    assert.equal(sent[0]!.name, 'PutCommand');
    assert.equal(sent[0]!.input.TableName, 'test-table');
    const { itemId, title, notes, addedBy } = sent[0]!.input.Item;
    assert.deepEqual({ itemId, title, notes, addedBy }, { itemId: '7', title: 'Note', notes: '', addedBy: USER.email });
  });

  it('refuses an item without id or title', async () => {
    const sent = fakeTable();
    for (const item of [{ title: 'x' }, { itemId: '1' }, { itemId: '1', title: '  ' }, { itemId: 1, title: 'x' }]) {
      assert.equal((await http.post('/dynamodb/item').send(item)).status, 400, JSON.stringify(item));
    }
    assert.equal(sent.length, 0);
  });

  it('lists and deletes items', async () => {
    const sent = fakeTable({ Items: [{ itemId: '7' }] });
    assert.deepEqual((await http.get('/dynamodb/items')).body, { items: [{ itemId: '7' }] });
    await http.delete('/dynamodb/item/7');
    assert.deepEqual(sent.map(s => s.name), ['ScanCommand', 'DeleteCommand']);
    assert.deepEqual(sent[1]!.input.Key, { itemId: '7' });
  });
});

describe('Lambda lab', () => {
  const note = { itemId: '1', title: 'Note', addedBy: 'me' };
  const invoke = (content: unknown, idToken = 'id-token') =>
    http.post('/lambda/invoke').set('x-id-token', idToken).send({ body: typeof content === 'string' ? content : JSON.stringify(content) });

  it("passes the note on with the user's own ID token", async () => {
    const post = mock.method(axios, 'post', async () => ({ status: 200, data: { saved: true } }));

    const { body } = await invoke(note);

    assert.equal(body.saved, true);
    assert.equal(body.invokedVia, 'backend-proxy');
    const options = (post.mock.calls[0]!.arguments as unknown[])[2] as { headers: Record<string, string> };
    assert.equal(options.headers['Authorization'], 'id-token');
  });

  it('checks the input before it calls AWS', async () => {
    const post = mock.method(axios, 'post', async () => ({ status: 200, data: {} }));
    assert.equal((await http.post('/lambda/invoke').send({ body: '{}' })).status, 401);
    assert.equal((await invoke('')).status, 400);
    assert.equal((await invoke('not json')).status, 400);
    assert.equal((await invoke({ ...note, title: ' ' })).status, 400);
    assert.equal(post.mock.callCount(), 0);
  });

  it('shows the answer of API Gateway when it refuses, and 502 when it cannot be reached', async () => {
    mock.method(axios, 'post', async () => { throw new axios.AxiosError('no', '', undefined, undefined, { status: 403, data: 'Forbidden' } as never); });
    assert.equal((await invoke(note)).status, 403);
    mock.restoreAll();
    mock.method(axios, 'post', async () => { throw new Error('offline'); });
    assert.equal((await invoke(note)).status, 502);
  });
});
