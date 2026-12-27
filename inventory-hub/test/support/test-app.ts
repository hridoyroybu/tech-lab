import 'reflect-metadata';
import type { INestApplicationContext, Type } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import { signGatewayRequest } from '../../src/common/gateway-signature';
import { CacheService } from '../../src/cache/cache.service';
import { RedisService } from '../../src/cache/redis.service';
import { DatabaseService } from '../../src/database/database.service';
import { SampleImporter } from '../../src/samples/sample-importer';
import { ADMIN, prepareDatabases, testEnv, VIEWER } from './databases';

export interface Answer { status: number; body: any; headers: Record<string, string> }

/** The real application, started inside the test, with empty test databases. */
export class TestApp {
  private constructor(private readonly app: INestApplicationContext & { getHttpServer(): any }) {}

  static async start(): Promise<TestApp> {
    await prepareDatabases();
    Object.assign(process.env, testEnv);
    const { createApi } = await import('../../src/main');
    const app = await createApi();
    app.useLogger(process.env['TEST_LOGS'] ? ['error', 'warn', 'log'] : false);
    await app.listen(0, '127.0.0.1');
    const test = new TestApp(app);
    await test.get(RedisService).attempt(r => r.flushdb()); // a Redis number that only these tests use
    await test.reset();
    return test;
  }

  get<T>(type: Type<T>): T { return this.app.get(type); }
  get databases(): DatabaseService { return this.get(DatabaseService); }
  close(): Promise<void> { return this.app.close(); }

  /** Empty tables. */
  async reset(): Promise<void> {
    await this.get(SampleImporter).clear();
    await (await this.databases.catalog()).query('TRUNCATE import_jobs');
    await this.get(CacheService).forget('products', 'dashboard', 'dashboard:last-good');
  }

  admin = this.client(ADMIN);
  viewer = this.client(VIEWER);

  /** Signs requests the same way the gateway (backend) does. */
  private client(email: string) {
    const send = (method: string, path: string, body?: object, headers: Record<string, string> = {}) =>
      this.signed(method, path, email, body, headers);
    return {
      get: (path: string, headers?: Record<string, string>) => send('GET', path, undefined, { 'x-read-after-write': '1', ...headers }),
      post: (path: string, body?: object, headers?: Record<string, string>) => send('POST', path, body ?? {}, headers),
      put: (path: string, body: object) => send('PUT', path, body),
      delete: (path: string) => send('DELETE', path),
    };
  }

  signedHeaders(method: string, pathWithQuery: string, email: string, payload?: string): Record<string, string> {
    const timestamp = new Date().toISOString();
    const requestId = randomUUID();
    const contentLength = payload === undefined ? '' : String(Buffer.byteLength(payload));
    const userId = `user-${email}`;
    return {
      'x-gateway-timestamp': timestamp, 'x-request-id': requestId, 'x-user-id': userId, 'x-user-email': email, 'x-user-role': '',
      'x-gateway-hmac': signGatewayRequest(testEnv['GATEWAY_HMAC_SECRET']!, {
        timestamp, requestId, method, pathWithQuery, userId, email, role: '', contentLength,
      }),
      ...(payload !== undefined && { 'content-type': 'application/json', 'content-length': contentLength }),
    };
  }

  async signed(method: string, path: string, email: string, body?: object, extra: Record<string, string> = {}): Promise<Answer> {
    const payload = body === undefined ? undefined : JSON.stringify(body);
    return this.raw(method, path, { ...this.signedHeaders(method, path, email, payload), ...extra }, payload);
  }

  async raw(method: string, path: string, headers: Record<string, string>, payload?: string): Promise<Answer> {
    const call = (request(this.app.getHttpServer()) as any)[method.toLowerCase()](path).set(headers);
    const res = payload === undefined ? await call : await call.send(payload);
    return { status: res.status, body: res.body, headers: res.headers };
  }
}
