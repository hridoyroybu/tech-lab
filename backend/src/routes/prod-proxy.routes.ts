import { Router, Request, Response } from 'express';
import http from 'http';
import crypto from 'crypto';
import { URL } from 'url';
import { config } from '../config';

/**
 * Streaming HTTP proxy that forwards all /prod/* requests to Server 2.
 *
 * Design decisions:
 * - Uses raw `http.request` instead of axios because axios buffers the entire
 *   response body. We need true streaming for SSE (Server-Sent Events) where
 *   the response never "ends" — it's a long-lived chunked stream.
 * - Strips the /prod prefix: /prod/jobs → /jobs on Server 2.
 * - Removes the original Authorization header (Server 2 doesn't validate JWTs).
 * - Attaches internal gateway headers (user identity, HMAC signature).
 * - Pipes the request body through for POST/PUT/PATCH (supports file uploads).
 * - Pipes the response back without buffering (supports SSE).
 */
export const prodProxyRouter = Router();

prodProxyRouter.all('*', (req: Request, res: Response) => {
  const targetUrl = new URL(config.DATAFLOW_HUB_URL);
  // Strip /prod prefix — req.url already has it removed since this router
  // is mounted at /prod, but req.url retains the remainder (e.g., /jobs/123)
  const targetPath = req.url; // Already relative to mount point
  const signaturePath = new URL(targetPath, targetUrl).pathname;

  const requestId = crypto.randomUUID();
  const timestamp = new Date().toISOString();

  // ── HMAC signature ──
  // Payload: "timestamp:requestId:METHOD:path"
  const hmacPayload = `${timestamp}:${requestId}:${req.method}:${signaturePath}`;
  const hmacSig = crypto
    .createHmac('sha256', config.GATEWAY_HMAC_SECRET)
    .update(hmacPayload)
    .digest('hex');

  // ── Build forwarded headers ──
  // Start with a copy of relevant original headers (content-type, accept, etc.)
  const forwardHeaders: Record<string, string> = {};

  // Forward content-type and content-length for request body
  if (req.headers['content-type']) {
    forwardHeaders['content-type'] = req.headers['content-type'] as string;
  }
  if (req.headers['content-length']) {
    forwardHeaders['content-length'] = req.headers['content-length'] as string;
  }
  if (req.headers['accept']) {
    forwardHeaders['accept'] = req.headers['accept'] as string;
  }
  if (req.headers['idempotency-key']) {
    forwardHeaders['idempotency-key'] = req.headers['idempotency-key'] as string;
  }

  // Internal gateway headers — user identity from verified JWT
  forwardHeaders['x-request-id']        = requestId;
  forwardHeaders['x-gateway-timestamp'] = timestamp;
  forwardHeaders['x-gateway-hmac']      = `sha256=${hmacSig}`;
  forwardHeaders['x-user-id']           = req.user?.sub as string ?? '';
  forwardHeaders['x-user-email']        = (req.user?.email as string) ?? '';
  forwardHeaders['x-user-role']         = (req.user?.['custom:role'] as string) ?? 'member';
  forwardHeaders['x-organization-id']   = (req.user?.['custom:org_id'] as string) ?? '';

  // ── Proxy request to Server 2 ──
  const proxyReq = http.request(
    {
      hostname: targetUrl.hostname,
      port: targetUrl.port || 3100,
      path: targetPath,
      method: req.method,
      headers: forwardHeaders,
    },
    (proxyRes) => {
      // Copy status code and headers from Server 2 response
      const statusCode = proxyRes.statusCode ?? 502;

      // Forward response headers (filter out hop-by-hop)
      const hopByHop = new Set(['connection', 'keep-alive', 'transfer-encoding']);
      const responseHeaders: Record<string, string | string[]> = {};
      for (const [key, value] of Object.entries(proxyRes.headers)) {
        if (!hopByHop.has(key.toLowerCase()) && value) {
          responseHeaders[key] = value as string | string[];
        }
      }

      // Ensure request ID is in the response
      responseHeaders['x-request-id'] = requestId;

      res.writeHead(statusCode, responseHeaders);

      // Stream the response body — critical for SSE support
      proxyRes.pipe(res);
    },
  );

  // ── Error handling ──
  proxyReq.on('error', (err) => {
    console.error(`[prod-proxy] Error forwarding to Server 2:`, err.message);
    if (!res.headersSent) {
      res.status(502).json({
        error: {
          code: 'BAD_GATEWAY',
          message: 'DataFlowHub service is unavailable',
          requestId,
        },
      });
    }
  });

  // ── Pipe request body to Server 2 (supports file uploads) ──
  req.pipe(proxyReq);
});
