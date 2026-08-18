import { Router, Request, Response } from 'express';

const router = Router();

/**
 * These routes are registered BEFORE the global cors() middleware in index.ts.
 * That means the global cors headers are NOT added — each endpoint manages its own CORS.
 * This makes it possible to demonstrate all three real browser scenarios live.
 */

// ── 1. Open — wildcard origin ──────────────────────────────────
// Any origin can read this response. Safe for fully public, read-only data.
router.get('/open', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.json({
    scenario: 'open',
    message: 'This endpoint allows any origin.',
    timestamp: new Date().toISOString(),
  });
});

// ── 2. Restricted — no CORS headers ────────────────────────────
// The browser will block this when called from a different origin (e.g. localhost:4200 → :3000).
// The server still responds 200 — blocking is 100% done by the browser, not the server.
router.get('/restricted', (_req: Request, res: Response) => {
  // intentionally no CORS headers
  res.json({
    scenario: 'restricted',
    message: 'You will never see this in a cross-origin browser request.',
    timestamp: new Date().toISOString(),
  });
});

// ── 3. Credentialed — origin-specific + credentials ─────────────
// Cookies / Authorization headers require an exact origin (no wildcard) AND
// Access-Control-Allow-Credentials: true.
router.options('/credentialed', (req: Request, res: Response) => {
  const origin = req.headers.origin ?? '';
  res.setHeader('Access-Control-Allow-Origin', origin);
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Access-Control-Allow-Methods', 'GET, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  res.setHeader('Access-Control-Max-Age', '86400');
  res.status(204).end();
});

router.get('/credentialed', (req: Request, res: Response) => {
  const origin = req.headers.origin ?? '';
  res.setHeader('Access-Control-Allow-Origin', 'http://localhost:4200');
  res.setHeader('Access-Control-Allow-Credentials', 'true');
  res.setHeader('Cache-Control', 'no-cache');
  res.json({
    scenario: 'credentialed',
    message: 'Credentials (cookies, auth headers) allowed — exact origin echoed back.',
    echoedOrigin: origin
    // timestamp: new Date().toISOString(),
  });
});

export { router as corsDemoRouter };


/**
 * Note For Dev: The actual production code should look like
 * Using cors library as a middleware
  app.use(cors({
    origin: ['https://app.yourdomain.com'],
    credentials: true,
    allowedHeaders: ['Authorization', 'Content-Type'],
    maxAge: 86400,
  }));
 */