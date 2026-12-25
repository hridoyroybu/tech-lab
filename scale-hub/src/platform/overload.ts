import type { NextFunction, Request, Response } from 'express';

/**
 * Per-replica load shedding + request metrics (slice 5).
 *
 * Little's law: in-flight = throughput × latency. When the replica is
 * saturated (DB pool, CPU), latency grows and so does in-flight. Past a
 * limit, accepting more only makes *every* request slower until clients time
 * out — so we answer 503 + Retry-After immediately instead ("shed").
 * Reads are shed first (at `readShare` of the limit); payments get the
 * remaining headroom. Health checks are never shed.
 */
export interface OverloadOptions { maxInflight: number; readShare: number }

interface Sample { at: number; ms: number; status: number; shed: boolean }

export class OverloadGuard {
  private inflight = 0;
  private samples: Sample[] = [];
  private next = 0;
  readonly totals = { requests: 0, shed: 0, errors5xx: 0 };

  constructor(private readonly opts: OverloadOptions, private readonly capacity = 30_000) {}

  middleware() {
    return (req: Request, res: Response, next: NextFunction) => {
      if (req.path.startsWith('/health')) return next();
      const isWrite = req.method !== 'GET';
      const limit = isWrite ? this.opts.maxInflight : Math.floor(this.opts.maxInflight * this.opts.readShare);
      const started = performance.now();
      this.totals.requests++;
      if (this.inflight >= limit) {
        this.totals.shed++;
        this.record({ at: Date.now(), ms: performance.now() - started, status: 503, shed: true });
        res.set('Retry-After', '1').set('X-Shed', '1')
          .status(503).json({ error: { code: 'OVERLOADED', message: 'Replica is at capacity, retry shortly' } });
        return;
      }
      this.inflight++;
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        this.inflight--;
        if (res.statusCode >= 500) this.totals.errors5xx++;
        this.record({ at: Date.now(), ms: performance.now() - started, status: res.statusCode, shed: false });
      };
      res.on('finish', finish);
      res.on('close', finish);
      next();
    };
  }

  private record(s: Sample) {
    if (this.samples.length < this.capacity) this.samples.push(s);
    else this.samples[this.next] = s;
    this.next = (this.next + 1) % this.capacity;
  }

  /** Stats over the last `windowMs` (default 10 s) on this replica. */
  snapshot(windowMs = 10_000) {
    const since = Date.now() - windowMs;
    const recent = this.samples.filter(s => s.at >= since);
    const served = recent.filter(s => !s.shed).map(s => s.ms).sort((a, b) => a - b);
    return {
      inflight: this.inflight,
      maxInflight: this.opts.maxInflight,
      readLimit: Math.floor(this.opts.maxInflight * this.opts.readShare),
      windowSeconds: windowMs / 1000,
      rps: Math.round((recent.length / (windowMs / 1000)) * 10) / 10,
      p50Ms: percentile(served, 0.5),
      p95Ms: percentile(served, 0.95),
      p99Ms: percentile(served, 0.99),
      shedInWindow: recent.filter(s => s.shed).length,
      errors5xxInWindow: recent.filter(s => !s.shed && s.status >= 500).length,
      totals: { ...this.totals },
    };
  }
}

/** Nearest-rank percentile of an ascending array; null when empty. */
export function percentile(sorted: number[], q: number): number | null {
  if (sorted.length === 0) return null;
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil(q * sorted.length) - 1));
  return Math.round(sorted[idx]! * 10) / 10;
}

/** Parses HAProxy's CSV stats into one row per API server. */
export function parseHaproxyCsv(csv: string, backend = 'scale_api') {
  const lines = csv.trim().split('\n');
  const header = (lines[0] ?? '').replace(/^#\s*/, '').split(',');
  const col = (row: string[], name: string) => row[header.indexOf(name)] ?? '';
  const num = (row: string[], name: string) => Number(col(row, name)) || 0;
  return lines.slice(1).map(l => l.split(','))
    .filter(r => col(r, 'pxname') === backend && col(r, 'svname') !== 'BACKEND' && col(r, 'svname') !== 'FRONTEND')
    .map(r => ({
      server: col(r, 'svname'),
      status: col(r, 'status'),
      currentConnections: num(r, 'scur'),
      queued: num(r, 'qcur'),
      responses: num(r, 'hrsp_1xx') + num(r, 'hrsp_2xx') + num(r, 'hrsp_3xx') + num(r, 'hrsp_4xx') + num(r, 'hrsp_5xx') + num(r, 'hrsp_other'),
      responses5xx: num(r, 'hrsp_5xx'),
      retries: num(r, 'wretr'),
      redispatches: num(r, 'wredis'),
    }));
}
