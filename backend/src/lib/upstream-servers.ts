import http from 'http';
import { logger } from './logger';

export interface Upstream {
  id: string;
  port: number;
  weight: number;
  requestCount: number;
  activeConnections: number;
  healthy: boolean;
  avgResponseMs: number;
  totalRequests: number;
  errors: number;
  startedAt: number;
}

// Three fake "backends" live on adjacent ports 3001–3003 (the main API uses
// 3000). Each runs as a plain http.Server in-process so the load-balancer demo
// has real network endpoints to proxy to without needing external services.
// Weights 3/2/1 give the LB visible bias when running weighted round-robin.
const upstreams: Upstream[] = [
  { id: 'A', port: 3001, weight: 3, requestCount: 0, activeConnections: 0, healthy: true, avgResponseMs: 0, totalRequests: 0, errors: 0, startedAt: Date.now() },
  { id: 'B', port: 3002, weight: 2, requestCount: 0, activeConnections: 0, healthy: true, avgResponseMs: 0, totalRequests: 0, errors: 0, startedAt: Date.now() },
  { id: 'C', port: 3003, weight: 1, requestCount: 0, activeConnections: 0, healthy: true, avgResponseMs: 0, totalRequests: 0, errors: 0, startedAt: Date.now() },
];

// Each upstream simulates different response times: A is fast, B medium, C slower
const BASE_DELAY: Record<string, number> = { A: 40, B: 90, C: 160 };

/**
 * Boot the three simulated upstream HTTP servers. Each request gets an
 * artificial setTimeout delay (BASE_DELAY + jitter) so the LB algorithms have
 * measurable, differentiable response times to surface in the UI.
 */
export function startUpstreams(): void {
  upstreams.forEach(u => {
    const server = http.createServer((req, res) => {
      // If marked unhealthy via toggle, respond with 503
      if (!u.healthy) {
        res.writeHead(503, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'Server unhealthy', serverId: u.id }));
        u.errors++;
        return;
      }

      u.activeConnections++;
      u.requestCount++;
      u.totalRequests++;

      const jitter = Math.floor(Math.random() * 30);
      const delay = BASE_DELAY[u.id] + jitter;

      setTimeout(() => {
        u.activeConnections = Math.max(0, u.activeConnections - 1);
        // rolling avg response time
        u.avgResponseMs = Math.round((u.avgResponseMs * (u.totalRequests - 1) + delay) / u.totalRequests);

        if (!res.headersSent) {
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({
            serverId: u.id,
            port: u.port,
            requestCount: u.requestCount,
            activeConnections: u.activeConnections,
            responseTimeMs: delay,
            weight: u.weight,
            timestamp: new Date().toISOString(),
          }));
        }
      }, delay);
    });

    // EADDRINUSE is the common case during dev — a stale node process is still
    // holding the port. Print an actionable message instead of letting the
    // whole backend crash on startup.
    server.on('error', (err: NodeJS.ErrnoException) => {
      if (err.code === 'EADDRINUSE') {
        logger.error(`[LB] Port ${u.port} already in use — upstream ${u.id} could not start. Kill the process using that port and restart.`);
      } else {
        logger.error(`[LB] Upstream ${u.id} error:`, err.message);
      }
    });
    server.listen(u.port, () =>
      logger.info(`[LB] Upstream ${u.id} listening on :${u.port}`)
    );
  });
}

export function getUpstreams(): Upstream[] { return upstreams; }
export function getHealthyUpstreams(): Upstream[] { return upstreams.filter(u => u.healthy); }
