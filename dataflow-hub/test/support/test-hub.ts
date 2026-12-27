import { FILES_DIR, TEST_DB } from './env';
import { signedHeaders } from './gateway';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { Worker } from 'bullmq';
import { Client } from 'pg';
import { freshDatabases } from '../../../test-support/stack';
import { app } from '../../src/app';
import { runMigrations } from '../../src/db/migrate';
import { pool } from '../../src/db/pool';
import { closeRedisClients, createRedisClient, getRedisClient } from '../../src/lib/redis';
import jobProcessor from '../../src/queue/job.processor';
import { closeQueue, QUEUE_NAME } from '../../src/queue/queue';

export interface Answer { status: number; headers: Headers; text: string; body: any }

/** The real service with an empty database, started inside the test. */
export class TestHub {
  private constructor(private readonly server: Server) {}

  static async start(): Promise<TestHub> {
    await freshDatabases(Client, TEST_DB);
    await getRedisClient().flushdb();
    await runMigrations();
    const server = app.listen(0, '127.0.0.1');
    await new Promise(r => server.once('listening', r));
    return new TestHub(server);
  }

  async stop(): Promise<void> {
    this.server.closeAllConnections();
    await new Promise(r => this.server.close(r));
    await closeQueue();
    await closeRedisClients();
    await pool.end();
    fs.rmSync(FILES_DIR, { recursive: true, force: true });
  }

  /** A user of the lab. Without a name: somebody new, who has no jobs yet. */
  user(userId: string = randomUUID()) {
    const send = (method: string, path: string, body?: Buffer, headers: Record<string, string> = {}) =>
      this.request(method, path, { ...signedHeaders({ method, path, userId, contentLength: body ? String(body.length) : '' }), ...headers }, body);

    return {
      get: (path: string) => send('GET', path),
      delete: (path: string) => send('DELETE', path),
      upload: async (content: string, { name = 'data.csv', fields = {}, headers = {} }: { name?: string; fields?: Record<string, string>; headers?: Record<string, string> } = {}) => {
        const form = new FormData();
        for (const [key, value] of Object.entries(fields)) form.set(key, value);
        form.set('file', new Blob([content]), name);
        const encoded = new Response(form);
        return send('POST', '/jobs/upload', Buffer.from(await encoded.arrayBuffer()), { 'content-type': encoded.headers.get('content-type')!, ...headers });
      },
    };
  }

  async request(method: string, path: string, headers: Record<string, string> = {}, body?: Buffer): Promise<Answer> {
    const res = await fetch(`http://127.0.0.1:${(this.server.address() as AddressInfo).port}${path}`, { method, headers, body });
    const text = await res.text();
    const isJson = res.headers.get('content-type')?.includes('json');
    return { status: res.status, headers: res.headers, text, body: isJson ? JSON.parse(text) : undefined };
  }

  /** Runs the real worker while `during` runs. Without it, uploads just wait in the queue. */
  async withWorker<T>(during: () => Promise<T>): Promise<T> {
    const connection = createRedisClient('test worker');
    const worker = new Worker(QUEUE_NAME, jobProcessor, { connection: connection as never });
    try {
      return await during();
    } finally {
      await worker.close();
      connection.disconnect();
    }
  }
}

export type User = ReturnType<TestHub['user']>;

/** Waits until a job has this status, and returns it. */
export async function waitForStatus(user: User, jobId: string, status: string): Promise<any> {
  let job: any;
  for (let i = 0; i < 200; i++) {
    job = (await user.get(`/jobs/${jobId}`)).body;
    if (job.status === status) return job;
    await new Promise(r => setTimeout(r, 50));
  }
  throw new Error(`job is still "${job?.status}" after 10 seconds, expected "${status}"`);
}
