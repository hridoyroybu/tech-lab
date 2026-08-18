export interface RequestRecord {
  timestamp: number;  // Date.now()
  method: string;
  path: string;       // normalized
  statusCode: number;
  durationMs: number;
}

// Circular buffer of the most recent 500 requests. Old entries are dropped via
// shift() in recordRequest — keeps memory bounded while still giving enough
// data for percentiles, top-routes, and a 60-second timeline.
const records: RequestRecord[] = [];
let allTimeCount = 0;

// ── Normalize obvious IDs out of paths ────────────────────────────
// Collapses /users/abc-123 → /users/:id so per-route stats aggregate cleanly
// instead of fragmenting into thousands of unique paths.
function normalizePath(path: string): string {
  return path
    .replace(/\/[0-9a-f-]{8,}/gi, '/:id')
    .replace(/\/\d+/g, '/:id');
}

/** Append a completed request to the buffer and bump the all-time counter. */
export function recordRequest(
  method: string,
  path: string,
  statusCode: number,
  durationMs: number,
): void {
  allTimeCount++;
  records.push({
    timestamp: Date.now(),
    method,
    path: normalizePath(path),
    statusCode,
    durationMs,
  });
  if (records.length > 500) records.shift();
}

/** Nearest-rank percentile on a pre-sorted array (e.g. p=0.95 → p95 latency). */
function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  const idx = Math.floor(p * sorted.length);
  return sorted[Math.min(idx, sorted.length - 1)];
}

/**
 * Compute a snapshot from the in-memory buffer: process stats, last-60s
 * volume/error rate, latency percentiles, status-code breakdown, top routes,
 * and a per-second timeline for the chart in the metrics page.
 */
export function getMetrics() {
  const now = Date.now();
  const cutoff = now - 60_000;

  const last60 = records.filter(r => r.timestamp > cutoff);
  const errorCount = last60.filter(r => r.statusCode >= 400).length;
  const avgDuration =
    last60.length === 0
      ? 0
      : last60.reduce((sum, r) => sum + r.durationMs, 0) / last60.length;

  // ── Latency percentiles (all records) ─────────────────────────
  const sortedDurations = records.map(r => r.durationMs).sort((a, b) => a - b);
  const p50 = percentile(sortedDurations, 0.5);
  const p95 = percentile(sortedDurations, 0.95);
  const p99 = percentile(sortedDurations, 0.99);

  // ── Status breakdown ──────────────────────────────────────────
  const statusBreakdown: Record<string, number> = { '2xx': 0, '3xx': 0, '4xx': 0, '5xx': 0 };
  for (const r of records) {
    const bucket = `${Math.floor(r.statusCode / 100)}xx`;
    if (bucket in statusBreakdown) statusBreakdown[bucket]++;
  }

  // ── Top routes ────────────────────────────────────────────────
  const routeMap = new Map<string, { count: number; totalMs: number; errors: number }>();
  for (const r of records) {
    const key = `${r.method} ${r.path}`;
    const existing = routeMap.get(key) ?? { count: 0, totalMs: 0, errors: 0 };
    existing.count++;
    existing.totalMs += r.durationMs;
    if (r.statusCode >= 400) existing.errors++;
    routeMap.set(key, existing);
  }
  const topRoutes = [...routeMap.entries()]
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 5)
    .map(([path, stats]) => ({
      path,
      count: stats.count,
      avgMs: Math.round(stats.totalMs / stats.count),
      errorRate: stats.count === 0 ? 0 : (stats.errors / stats.count) * 100,
    }));

  // ── Timeline: 60 1-second buckets ────────────────────────────
  // i=59 is the oldest bucket (60s ago), i=0 is the newest (just-elapsed
  // second). Output is ordered oldest → newest so the chart renders left-to-right.
  const timeline: { second: number; count: number; errors: number }[] = [];
  for (let i = 59; i >= 0; i--) {
    const bucketStart = now - (i + 1) * 1000;
    const bucketEnd   = now - i * 1000;
    const bucket = records.filter(r => r.timestamp >= bucketStart && r.timestamp < bucketEnd);
    timeline.push({
      second: 60 - i,
      count: bucket.length,
      errors: bucket.filter(r => r.statusCode >= 400).length,
    });
  }

  return {
    uptime: process.uptime(),
    memoryMB: process.memoryUsage().heapUsed / 1e6,
    totalRequests: allTimeCount,
    last60s: {
      count: last60.length,
      errorCount,
      errorRate: last60.length === 0 ? 0 : (errorCount / last60.length) * 100,
      avgDuration: Math.round(avgDuration),
    },
    latency: { p50, p95, p99 },
    statusBreakdown,
    topRoutes,
    timeline,
  };
}
