import { Injectable, NestMiddleware } from '@nestjs/common';
import type { NextFunction, Request, Response } from 'express';
import { RedisService } from '../cache/redis.service';
import { RequestContext, type CacheHit, type QueryHit } from '../common/request-context';
import { AppConfig } from '../config/app-config';

export interface TrailEntry {
  at: string; method: string; path: string; status: number; ms: number;
  instance: string; databases: QueryHit[]; cache: CacheHit[];
}

const KEY = 'inventory:trail';
const KEEP = 50;

/**
 * Writes down, for every finished request, which API copy answered and which
 * databases it used. Only the last 50 are kept, in Redis, so all copies share
 * one list. This and QueryTraceSubscriber are all the tracing there is.
 */
@Injectable()
export class RequestTrail implements NestMiddleware {
  constructor(private readonly redis: RedisService, private readonly config: AppConfig) {}

  use(req: Request, res: Response, next: NextFunction): void {
    const started = performance.now();
    const ctx = RequestContext.current();
    res.on('finish', () => {
      const entry: TrailEntry = {
        at: new Date().toISOString(), method: req.method, path: req.originalUrl, status: res.statusCode,
        ms: round(performance.now() - started), instance: this.config.instance,
        databases: [...(ctx?.queries.values() ?? [])].map(q => ({ ...q, ms: round(q.ms) })),
        cache: ctx?.cache ?? [],
      };
      void this.redis.attempt(r => r.multi().lpush(KEY, JSON.stringify(entry)).ltrim(KEY, 0, KEEP - 1).exec());
    });
    next();
  }

  async recent(): Promise<TrailEntry[]> {
    return ((await this.redis.attempt(r => r.lrange(KEY, 0, KEEP - 1))) ?? []).map(text => JSON.parse(text) as TrailEntry);
  }
}

const round = (n: number) => Math.round(n * 10) / 10;
