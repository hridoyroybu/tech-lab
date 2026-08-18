import { Router, Request, Response } from 'express';
import http from 'http';
import { getUpstreams, getHealthyUpstreams, Upstream } from '../lib/upstream-servers';
import {
  roundRobin,
  weightedRoundRobin,
  leastConnections,
  random,
  ipHash,
  resetAlgorithmIndices,
} from '../lib/lb-algorithms';

export const lbRouter = Router();

// ── Core proxy helper ─────────────────────────────────────────
/**
 * Forwards the request to the chosen upstream over plain HTTP, parses the
 * upstream's JSON, and wraps it with which algorithm picked which server and
 * how long the round-trip took. Treats parse errors as 502, network errors
 * as 502 (counted as upstream errors), and timeouts as 504.
 */
function proxyToUpstream(upstream: Upstream, res: Response, algorithm: string): void {
  const start = Date.now();
  const proxyReq = http.request(
    { hostname: '127.0.0.1', port: upstream.port, path: '/handle', method: 'GET', timeout: 3000 },
    (proxyRes) => {
      let body = '';
      proxyRes.on('data', chunk => body += chunk);
      proxyRes.on('end', () => {
        try {
          const data = JSON.parse(body);
          res.json({ ...data, algorithm, proxyLatencyMs: Date.now() - start, chosenServer: upstream.id });
        } catch {
          res.status(502).json({ error: 'Bad gateway — upstream parse error' });
        }
      });
    }
  );
  proxyReq.on('error', (err) => {
    upstream.errors++;
    res.status(502).json({ error: `Upstream ${upstream.id} unreachable: ${err.message}`, algorithm });
  });
  proxyReq.on('timeout', () => {
    proxyReq.destroy();
    res.status(504).json({ error: `Upstream ${upstream.id} timed out`, algorithm });
  });
  proxyReq.end();
}

// ── GET /api/lb/request?algorithm=... ─────────────────────────
/** Pick an upstream using the requested algorithm and proxy a single request to it. */
lbRouter.get('/request', (req: Request, res: Response) => {
  const algorithm = (req.query['algorithm'] as string) || 'round-robin';
  const healthy = getHealthyUpstreams();

  if (!healthy.length) {
    res.status(503).json({ error: 'All upstreams unhealthy' });
    return;
  }

  let upstream: Upstream | null = null;

  switch (algorithm) {
    case 'weighted':
      upstream = weightedRoundRobin(healthy);
      break;
    case 'least-connections':
      upstream = leastConnections(healthy);
      break;
    case 'random':
      upstream = random(healthy);
      break;
    case 'ip-hash': {
      const clientIp = (req.headers['x-forwarded-for'] as string) || req.socket.remoteAddress || '127.0.0.1';
      upstream = ipHash(healthy, clientIp);
      break;
    }
    case 'round-robin':
    default:
      upstream = roundRobin(healthy);
      break;
  }

  if (!upstream) {
    res.status(503).json({ error: 'No upstream available' });
    return;
  }

  proxyToUpstream(upstream, res, algorithm);
});

// ── GET /api/lb/upstreams ─────────────────────────────────────
lbRouter.get('/upstreams', (_req: Request, res: Response) => {
  res.json(getUpstreams());
});

// ── POST /api/lb/upstreams/:id/toggle ─────────────────────────
/** Flip an upstream's healthy flag and reset RR/WRR cursors so distribution stays even. */
lbRouter.post('/upstreams/:id/toggle', (req: Request, res: Response) => {
  const { id } = req.params;
  const upstreams = getUpstreams();
  const upstream = upstreams.find(u => u.id === id);

  if (!upstream) {
    res.status(404).json({ error: `Upstream ${id} not found` });
    return;
  }

  upstream.healthy = !upstream.healthy;
  resetAlgorithmIndices();

  res.json(upstream);
});

// ── POST /api/lb/upstreams/reset ──────────────────────────────
/** Zero out the per-upstream stats counters (request counts, errors, avg latency, etc.). */
lbRouter.post('/upstreams/reset', (_req: Request, res: Response) => {
  const upstreams = getUpstreams();
  for (const u of upstreams) {
    u.requestCount = 0;
    u.totalRequests = 0;
    u.errors = 0;
    u.avgResponseMs = 0;
    u.activeConnections = 0;
  }
  resetAlgorithmIndices();
  res.json({ reset: true });
});
