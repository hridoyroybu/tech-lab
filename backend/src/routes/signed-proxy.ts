import { Router, Request, Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import { URL } from 'url';
import { signGatewayRequest } from '../lib/gateway-signature';
import { logger } from '../lib/logger';

export interface SignedProxyOptions {
  /** Human name used in errors/logs, e.g. "DataFlowHub". */
  service: string;
  /** Base URL of the internal service (read per request so tests can change it). */
  target: () => string;
  /** HMAC secret shared with that service only; null = route disabled (503). */
  secret: () => string | null;
  /** Extra request headers to pass through besides content-type/length, accept, idempotency-key. */
  forwardHeaders?: string[];
}

const HOP_BY_HOP = new Set(['connection', 'keep-alive', 'transfer-encoding']);

/**
 * Streaming reverse proxy that signs every request for an internal service.
 *
 * - Raw `http.request` (not axios) so bodies and responses stream: uploads
 *   and SSE work without buffering.
 * - The mount prefix is stripped by Express (`/prod/jobs` → `/jobs`).
 * - The client's Authorization header is NOT forwarded; identity comes only
 *   from the verified JWT (`req.user`) and is covered by the HMAC v2
 *   signature (lib/gateway-signature.ts) with a one-time request id.
 * - Each internal service gets its own secret, so a leaked secret for one
 *   service can't be used to forge requests to another.
 */
export function createSignedProxy(opts: SignedProxyOptions): Router {
  const router = Router();
  const passThrough = ['content-type', 'content-length', 'accept', 'idempotency-key', ...(opts.forwardHeaders ?? [])];

  router.all('*', (req: Request, res: Response) => {
    const requestId = crypto.randomUUID();
    const secret = opts.secret();
    if (!secret) {
      res.status(503).json({ error: { code: 'SERVICE_DISABLED', message: `${opts.service} is not configured`, requestId } });
      return;
    }

    const targetUrl = new URL(opts.target());
    const targetPath = req.url; // relative to the mount point, includes the query string
    const timestamp = new Date().toISOString();
    const userId = (req.user?.sub as string | undefined) ?? '';
    const email = (req.user?.email as string | undefined) ?? '';
    const role = (req.user?.['custom:role'] as string | undefined) ?? 'member';
    const contentLength = (req.headers['content-length'] as string | undefined) ?? '';

    const signature = signGatewayRequest(secret, {
      timestamp, requestId, method: req.method, pathWithQuery: targetPath, userId, email, role, contentLength,
    });

    const headers: Record<string, string> = {};
    for (const name of passThrough) {
      const v = req.headers[name];
      if (typeof v === 'string') headers[name] = v;
    }
    headers['x-request-id'] = requestId;
    headers['x-gateway-timestamp'] = timestamp;
    headers['x-gateway-hmac'] = signature;
    headers['x-user-id'] = userId;
    headers['x-user-email'] = email;
    headers['x-user-role'] = role;

    const proxyReq = http.request(
      {
        hostname: targetUrl.hostname,
        port: targetUrl.port || 80,
        path: targetPath,
        method: req.method,
        headers,
      },
      proxyRes => {
        const out: Record<string, string | string[]> = {};
        for (const [key, value] of Object.entries(proxyRes.headers)) {
          if (value && !HOP_BY_HOP.has(key.toLowerCase())) out[key] = value;
        }
        out['x-request-id'] = requestId;
        res.writeHead(proxyRes.statusCode ?? 502, out);
        proxyRes.pipe(res); // stream (SSE-safe)
      },
    );

    proxyReq.on('error', err => {
      logger.error(`[proxy:${opts.service}] upstream error:`, err.message);
      if (!res.headersSent) {
        res.status(502).json({ error: { code: 'BAD_GATEWAY', message: `${opts.service} is unavailable`, requestId } });
      } else {
        res.end();
      }
    });

    req.pipe(proxyReq);
  });

  return router;
}
