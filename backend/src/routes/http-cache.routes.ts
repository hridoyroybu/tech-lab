import { Router, Request, Response } from 'express';

const router = Router();

// ── Cache-Control ─────────────────────────────────────────────
/**
 * Echo a random value while emitting whatever Cache-Control directive the
 * caller asked for. Lets the demo show how browsers/intermediaries honor
 * max-age, no-cache, no-store, public/private, and stale-while-revalidate.
 */
router.get('/cache-control', (req: Request, res: Response) => {
  const directive = (req.query['directive'] as string) || 'max-age';

  switch (directive) {
    case 'max-age':
      res.setHeader('Cache-Control', 'public, max-age=30');
      break;
    case 'no-cache':
      res.setHeader('Cache-Control', 'no-cache');
      break;
    case 'no-store':
      res.setHeader('Cache-Control', 'no-store');
      break;
    case 'public':
      res.setHeader('Cache-Control', 'public, max-age=60');
      break;
    case 'private':
      res.setHeader('Cache-Control', 'private, max-age=60');
      break;
    case 'swr':
      res.setHeader('Cache-Control', 'public, max-age=10, stale-while-revalidate=30');
      break;
    default:
      res.setHeader('Cache-Control', 'public, max-age=30');
  }

  res.json({
    directive,
    timestamp: new Date().toISOString(),
    value: Math.random(),
  });
});

// ── ETag ──────────────────────────────────────────────────────
// Module-level mutable state — fine for a demo (single process, no persistence
// needed). In a real app this would live in the DB or a cache layer.
let resourceVersion = { data: 'Hello from Tech Lab', version: 1 };

/**
 * Conditional GET via ETag. If the client sent If-None-Match equal to our
 * current ETag, return 304 Not Modified with no body — saving bandwidth.
 * Otherwise return the body and the fresh ETag.
 */
router.get('/etag', (req: Request, res: Response) => {
  const etag = `"v${resourceVersion.version}"`;
  const clientEtag = req.headers['if-none-match'];

  if (clientEtag && clientEtag === etag) {
    return res.status(304).end();
  }

  res.setHeader('ETag', etag);
  res.setHeader('Cache-Control', 'no-cache');
  res.json({
    data: resourceVersion.data,
    version: resourceVersion.version,
    etag,
    timestamp: new Date().toISOString(),
  });
});

/** Bumps the resource version so the next /etag GET will no longer match the client's cached ETag. */
router.post('/etag/update', (_req: Request, res: Response) => {
  resourceVersion.version += 1;
  resourceVersion.data = `Hello from Tech Lab (v${resourceVersion.version})`;
  const etag = `"v${resourceVersion.version}"`;

  res.setHeader('ETag', etag);
  res.json({
    data: resourceVersion.data,
    version: resourceVersion.version,
    etag,
    timestamp: new Date().toISOString(),
  });
});

// ── Last-Modified ─────────────────────────────────────────────
let lastModifiedDate = new Date();

/**
 * Conditional GET via Last-Modified. If the client's If-Modified-Since
 * timestamp is >= our last-modified date, return 304. Coarser than ETag
 * (1-second resolution, doesn't detect rollbacks) but cheaper to generate.
 */
router.get('/last-modified', (req: Request, res: Response) => {
  const ifModifiedSince = req.headers['if-modified-since'];

  if (ifModifiedSince) {
    const clientDate = new Date(ifModifiedSince);
    if (clientDate >= lastModifiedDate) {
      return res.status(304).end();
    }
  }

  res.setHeader('Last-Modified', lastModifiedDate.toUTCString());
  res.setHeader('Cache-Control', 'no-cache');
  res.json({
    data: 'Static content',
    lastModified: lastModifiedDate.toISOString(),
  });
});

router.post('/last-modified/touch', (_req: Request, res: Response) => {
  lastModifiedDate = new Date();
  res.json({ lastModified: lastModifiedDate.toISOString() });
});

export { router as httpCacheRouter };
