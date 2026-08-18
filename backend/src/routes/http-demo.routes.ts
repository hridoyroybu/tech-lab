import { Router, Request, Response } from 'express';

const router = Router();

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms));

// ── 2xx Success ───────────────────────────────────────────────
router.get('/200', (_req, res: Response) => {
  res.status(200).json({ status: 200, message: 'OK — request succeeded.', hint: 'The standard success response for GET requests.' });
});

router.post('/201', (req: Request, res: Response) => {
  res.status(201).json({ status: 201, message: 'Created — resource was created.', received: req.body, hint: 'Returned after a successful POST that creates a new resource. Include a Location header pointing to the new resource.' });
});

router.get('/204', (_req, res: Response) => {
  // 204 has no body — intentional
  res.status(204).end();
});

// ── 3xx Redirection ───────────────────────────────────────────
router.get('/301', (_req, res: Response) => {
  res.status(301).setHeader('Location', '/api/http-demo/200').json({ status: 301, message: 'Moved Permanently — update your bookmarks.', location: '/api/http-demo/200', hint: 'Browsers and crawlers cache this forever. Use 308 for permanent redirects of non-GET methods.' });
});

router.get('/302', (_req, res: Response) => {
  res.status(302).setHeader('Location', '/api/http-demo/200').json({ status: 302, message: 'Found — temporary redirect.', location: '/api/http-demo/200', hint: 'Temporary. Browsers do not cache it. The original URL should be used for future requests.' });
});

// ── 4xx Client errors ─────────────────────────────────────────
router.all('/400', (_req, res: Response) => {
  res.status(400).json({ status: 400, error: 'Bad Request', message: 'The request was malformed or missing required fields.', hint: 'Always include a body explaining what was wrong — clients need to know how to fix it.' });
});

router.all('/401', (_req, res: Response) => {
  res.status(401).setHeader('WWW-Authenticate', 'Bearer realm="tech-lab"').json({ status: 401, error: 'Unauthorized', message: 'No valid credentials provided.', hint: 'Means "unauthenticated" despite the name. The WWW-Authenticate header tells clients how to authenticate.' });
});

router.all('/403', (_req, res: Response) => {
  res.status(403).json({ status: 403, error: 'Forbidden', message: 'You are authenticated but do not have permission.', hint: 'Unlike 401, the server knows who you are — it just will not let you do this. Do not expose why.' });
});

router.all('/404', (_req, res: Response) => {
  res.status(404).json({ status: 404, error: 'Not Found', message: 'The requested resource does not exist.', hint: 'Return 404 even when you know the resource existed — leaking existence is an information disclosure.' });
});

router.all('/422', (req: Request, res: Response) => {
  res.status(422).json({ status: 422, error: 'Unprocessable Entity', message: 'Syntax is valid but semantics are wrong.', example: 'end_date before start_date', hint: 'Use 400 for malformed syntax, 422 for logically invalid input that the server understands but cannot process.' });
});

router.all('/429', (_req, res: Response) => {
  res.status(429).setHeader('Retry-After', '60').json({ status: 429, error: 'Too Many Requests', message: 'Rate limit exceeded. Try again in 60 seconds.', hint: 'Always include Retry-After so clients know when to retry. Back-off exponentially on the client side.' });
});

// ── 5xx Server errors ─────────────────────────────────────────
router.all('/500', (_req, res: Response) => {
  res.status(500).json({ status: 500, error: 'Internal Server Error', message: 'Something went wrong on the server.', hint: 'Never leak stack traces or internal details to clients in production. Log them server-side instead.' });
});

router.all('/503', (_req, res: Response) => {
  res.status(503).setHeader('Retry-After', '30').json({ status: 503, error: 'Service Unavailable', message: 'The server is temporarily down for maintenance.', hint: 'Used during deployments or when a dependency is down. Retry-After tells load balancers when to route traffic back.' });
});

// ── Special behaviours ────────────────────────────────────────
router.get('/slow', async (_req, res: Response) => {
  await sleep(2000);
  res.json({ status: 200, message: 'Finally! This took 2 seconds.', hint: 'Simulate slow DB queries, external APIs, or heavy computation. Always set a client-side timeout.' });
});

router.all('/echo', (req: Request, res: Response) => {
  res.json({
    method:  req.method,
    path:    req.path,
    headers: req.headers,
    query:   req.query,
    body:    req.body,
    hint:    'Echo endpoint — useful for debugging request shape.',
  });
});

router.get('/headers', (req: Request, res: Response) => {
  res.setHeader('X-Custom-Header', 'tech-lab-demo')
     .setHeader('Cache-Control', 'no-store')
     .setHeader('X-Request-Id', Math.random().toString(36).slice(2))
     .json({
       yourRequestHeaders: req.headers,
       hint: 'Check the Response Headers tab — X-Custom-Header and X-Request-Id were added by the server.',
     });
});

export { router as httpDemoRouter };
