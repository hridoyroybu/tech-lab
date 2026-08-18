import { Component, OnDestroy, signal, AfterViewInit, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { NotificationService } from 'src/services/notification.service';

interface TocSection {
  id: string;
  label: string;
  subsections?: { id: string; label: string }[];
}

interface TraceStep {
  file: string;    // exact filename, e.g. "redis.component.ts"
  method: string;  // method / event, e.g. "kvSet()"
  note: string;    // what it does
}

@Component({
  selector: 'app-dev-guide',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './dev-guide.component.html',
  styleUrl: './dev-guide.component.scss',
})
export class DevGuideComponent implements AfterViewInit, OnDestroy, OnInit {

  tocOpen = signal(false);
  activeId = signal('overview');
  expandedTraces = signal<Record<string, boolean>>({});

  toggleTrace(key: string): void {
    this.expandedTraces.update(v => ({ ...v, [key]: !v[key] }));
  }

  isExpanded(key: string): boolean {
    return !!this.expandedTraces()[key];
  }

  private observer: IntersectionObserver | null = null;

  readonly toc: TocSection[] = [
    { id: 'overview', label: '1. Project Overview' },
    { id: 'repo', label: '2. Repository Structure' },
    { id: 'env-setup', label: '3. Environment Setup' },
    {
      id: 'auth-pkce', label: '4. Authentication (PKCE)',
      subsections: [
        { id: 'auth-login', label: 'Login flow' },
        { id: 'auth-callback', label: 'Callback & token exchange' },
        { id: 'auth-guard', label: 'Route guard' },
        { id: 'auth-intercept', label: 'HTTP interceptor' },
      ]
    },
    { id: 'google-login', label: '5. Google Social Login' },
    { id: 'api-call', label: '6. Protected API Call' },
    {
      id: 'websockets', label: '7. WebSockets',
      subsections: [
        { id: 'ws-backend', label: 'Backend (Socket.io)' },
        { id: 'ws-frontend', label: 'Frontend service & component' },
      ]
    },
    { id: 'graphql', label: '8. GraphQL' },
    {
      id: 'web-push', label: '9. Web Push Notifications',
      subsections: [
        { id: 'push-sw', label: 'Service Worker' },
        { id: 'push-subscribe', label: 'Subscription flow' },
        { id: 'push-send', label: 'Send from backend' },
      ]
    },
    { id: 'redis', label: '10. Redis Integration' },
    { id: 'new-feature', label: '11. Adding a New Feature' },
    { id: 'aws', label: '12. AWS Cloud Features' },
    { id: 'errors', label: '13. Error Handling' },
    { id: 'conventions', label: '14. Coding Conventions' },
    {
      id: 'web-security', label: '15. Web Security Features',
      subsections: [
        { id: 'ws-internet', label: 'How the Internet Works' },
        { id: 'ws-browser', label: 'How Browsers Work' },
        { id: 'ws-server-security', label: 'Server Security' },
        { id: 'ws-api-security', label: 'API Security Best Practices' },
      ]
    },
    { id: 'sql-injection', label: '16. SQL Injection' },
    { id: 'sse', label: '17. Server-Sent Events' },
    { id: 'http-cache', label: '18. HTTP Caching' },
    { id: 'message-queues', label: '19. Message Queues (BullMQ)' },
    { id: 'observability', label: '20. Observability & Metrics' },
    { id: 'load-balancing', label: '21. Load Balancing' },
    { id: 'concurrency', label: '22. Concurrency & Distributed Locks' },
  ];

  // ─── Implementation traces ───────────────────────────────────────────────
  // Step-by-step: view event → component method → HTTP → backend → final op.

  readonly traces: Record<string, TraceStep[]> = {

    pkceLogin: [
      { file: 'nav.component.html', method: '(click)="login()"', note: 'user clicks Log in button' },
      { file: 'auth.service.ts', method: 'login()', note: 'entry point — starts PKCE flow' },
      { file: 'auth.service.ts', method: 'generateCodeVerifier()', note: '32 random bytes → base64url string' },
      { file: 'auth.service.ts', method: 'generateCodeChallenge(verifier)', note: 'SHA-256 hash via crypto.subtle.digest → base64url' },
      { file: 'auth.service.ts', method: 'sessionStorage.setItem(pkce_verifier)', note: 'persists verifier across the redirect' },
      { file: 'auth.service.ts', method: 'window.location.href = CognitoURL', note: 'hard redirect → Cognito Hosted UI' },
    ],

    pkceCallback: [
      { file: 'auth-callback.component.ts', method: 'ngOnInit()', note: 'Cognito redirects back to /callback?code=XYZ' },
      { file: 'auth-callback.component.ts', method: 'route.queryParams.subscribe()', note: 'reads code from URL query string' },
      { file: 'auth.service.ts', method: 'exchangeCode(code, verifier)', note: 'calls http.get(/auth/callback?code=...&code_verifier=...)' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'no token yet — request passes through unchanged' },
      { file: 'auth.routes.ts', method: 'GET /auth/callback', note: 'Express route receives code + verifier' },
      { file: 'auth.routes.ts', method: 'axios.post(COGNITO_TOKEN_ENDPOINT)', note: 'exchanges code with Cognito using client_secret' },
      { file: 'auth.service.ts', method: 'tap(tokens => ...)', note: 'stores access_token + id_token in memory' },
      { file: 'auth.service.ts', method: 'decodeJwt(id_token)', note: 'parses JWT claims — sets this.user' },
      { file: 'auth-callback.component.ts', method: 'router.navigate(["/"])', note: 'redirects to home on success' },
    ],

    googleLogin: [
      { file: 'nav.component.html', method: '(click)="loginWithGoogle()"', note: 'user clicks Sign in with Google' },
      { file: 'auth.service.ts', method: 'loginWithProvider("Google")', note: 'same PKCE flow but adds identity_provider param' },
      { file: 'auth.service.ts', method: 'generateCodeVerifier()', note: '32 random bytes → base64url' },
      { file: 'auth.service.ts', method: 'generateCodeChallenge(verifier)', note: 'SHA-256 via Web Crypto API' },
      { file: 'auth.service.ts', method: 'window.location.href = CognitoURL + &identity_provider=Google', note: 'Cognito skips its own UI, goes straight to Google' },
      { file: '— Google OAuth —', method: 'Google consent screen', note: 'user approves, Google redirects back to Cognito' },
      { file: '— Cognito —', method: 'issues authorization code', note: 'same code as PKCE — redirects to /callback' },
      { file: 'auth-callback.component.ts', method: '→ same callback flow as PKCE', note: 'token exchange, storage, navigation identical' },
    ],

    protectedApi: [
      { file: 'any.component.ts', method: 'http.get("/api/me")', note: 'component makes HttpClient request' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'reads token from AuthService' },
      { file: 'auth.interceptor.ts', method: 'req.clone({ Authorization: Bearer <token> })', note: 'clones request with auth header attached' },
      { file: 'api.routes.ts', method: 'apiRouter.use(verifyToken)', note: 'all /api/* routes run this middleware first' },
      { file: 'middleware.ts', method: 'verifyToken()', note: 'extracts Bearer token from Authorization header' },
      { file: 'cognito.ts', method: 'verifyAccessToken(token)', note: 'calls jwtVerify with Cognito JWKS' },
      { file: 'cognito.ts', method: 'createRemoteJWKSet(JWKS_URL)', note: 'fetches + caches Cognito public keys (jose)' },
      { file: 'middleware.ts', method: 'req.user = payload; next()', note: 'attaches decoded claims, passes to route handler' },
      { file: 'api.routes.ts', method: 'GET /me handler → res.json(req.user)', note: 'returns decoded JWT claims to browser' },
    ],

    wsConnect: [
      { file: 'dashboard.component.ts', method: 'ngOnInit()', note: 'component initialises on /websockets route' },
      { file: 'socket.service.ts', method: 'connect(token)', note: 'creates io(url, { auth: { token } })' },
      { file: '— Socket.io client —', method: 'WebSocket handshake', note: 'sends auth.token in handshake payload' },
      { file: 'posts.socket.ts', method: 'io.use(middleware)', note: 'runs before connection is accepted' },
      { file: 'cognito.ts', method: 'verifyAccessToken(socket.handshake.auth.token)', note: 'validates JWT — rejects if invalid' },
      { file: 'posts.socket.ts', method: 'socket.data.user = payload; next()', note: 'connection accepted, user attached to socket' },
      { file: 'dashboard.component.ts', method: 'socket.emit("post:request-history")', note: 'requests last 50 posts immediately after connect' },
      { file: 'posts.socket.ts', method: 'socket.emit("post:history", posts)', note: 'sends history back to the requesting socket only' },
    ],

    wsMessage: [
      { file: 'dashboard.component.html', method: '(click)="submit()"', note: 'user submits post form' },
      { file: 'dashboard.component.ts', method: 'submit()', note: 'calls socket.emit("post:submit", data)' },
      { file: 'socket.service.ts', method: 'emit("post:submit", data)', note: 'forwards via this.socket.emit()' },
      { file: 'posts.socket.ts', method: 'socket.on("post:submit", handler)', note: 'server receives the event' },
      { file: 'posts.socket.ts', method: 'posts.push(post)', note: 'stores post in in-memory array' },
      { file: 'posts.socket.ts', method: 'io.emit("post:new", post)', note: 'broadcasts to ALL connected clients' },
      { file: 'socket.service.ts', method: 'on<Post>("post:new")', note: 'Observable emits for every connected tab' },
      { file: 'dashboard.component.ts', method: '.subscribe(post => this.posts = [...])', note: 'each tab appends the new post to its list' },
    ],

    graphql: [
      { file: 'graphql.component.html', method: '(click)="runQuery()"', note: 'user clicks Run in the query playground' },
      { file: 'graphql.component.ts', method: 'runQuery()', note: 'calls http.post("/graphql", { query, variables })' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Authorization: Bearer <token>' },
      { file: 'index.ts', method: 'app.use("/graphql", verifyToken, createHandler)', note: 'verifyToken runs before handler' },
      { file: 'middleware.ts', method: 'verifyToken()', note: 'validates JWT, attaches req.user' },
      { file: 'graphql-http', method: 'createHandler({ schema })', note: 'parses query string, validates against schema' },
      { file: 'schema.ts', method: 'resolver(root, args)', note: 'executes the query or mutation logic' },
      { file: 'graphql-http', method: 'res.json({ data })', note: 'returns result or { errors } back to component' },
    ],

    pushSubscribe: [
      { file: 'push.component.html', method: '(click)="subscribe()"', note: 'user clicks Subscribe to notifications' },
      { file: 'push.component.ts', method: 'subscribe()', note: 'waits for navigator.serviceWorker.ready' },
      { file: 'Browser Push API', method: 'pushManager.subscribe({ applicationServerKey: VAPID_PUBLIC })', note: 'registers endpoint with browser push service (FCM/Mozilla)' },
      { file: 'push.component.ts', method: 'http.post("/api/push/subscribe", subscription)', note: 'sends endpoint + keys to backend for storage' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'push.routes.ts', method: 'POST /subscribe handler', note: 'stores subscription object keyed by req.user.sub' },
    ],

    pushSend: [
      { file: 'push.component.html', method: '(click)="sendNotification()"', note: 'user clicks Send notification' },
      { file: 'push.component.ts', method: 'sendNotification()', note: 'calls http.post("/api/push/send", { title, body })' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'push.routes.ts', method: 'POST /send handler', note: 'looks up stored subscription by req.user.sub' },
      { file: 'push.routes.ts', method: 'webpush.sendNotification(sub, payload)', note: 'signs payload with VAPID private key, sends to push service' },
      { file: '— Push Service —', method: 'delivers encrypted push', note: 'FCM / Mozilla forwards to browser' },
      { file: 'sw.js', method: 'self.addEventListener("push", handler)', note: 'service worker wakes up (even if tab is closed)' },
      { file: 'sw.js', method: 'registration.showNotification()', note: 'displays notification to user' },
    ],

    redisKV: [
      { file: 'redis.component.html', method: '(click)="kvSet()"', note: 'user clicks Set button in KV tab' },
      { file: 'redis.component.ts', method: 'kvSet()', note: 'calls http.post("/api/redis/set", { key, value, ttl })' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Authorization: Bearer <token>' },
      { file: 'api.routes.ts', method: 'apiRouter.use("/redis", redisRouter)', note: 'routes /api/redis/* to redis router' },
      { file: 'middleware.ts', method: 'verifyToken()', note: 'validates JWT, attaches req.user' },
      { file: 'redis.routes.ts', method: 'POST /set handler', note: 'extracts key, value, ttl from req.body' },
      { file: 'redis.ts', method: 'withRedis(fn)', note: 'wraps operation with 3 s timeout via Promise.race' },
      { file: 'redis.ts', method: 'getRedisClient()', note: 'returns or creates lazy ioredis singleton' },
      { file: '— ioredis —', method: 'r.set(key, value, "EX", ttl)', note: 'writes to Redis; key auto-expires after ttl seconds' },
    ],

    redisPubSub: [
      { file: 'redis.component.html', method: '(click)="publish()"', note: 'user types message and clicks Publish' },
      { file: 'redis.component.ts', method: 'publish()', note: 'calls http.post("/api/redis/publish", { message })' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'redis.routes.ts', method: 'POST /publish handler', note: 'calls withRedis(r => r.publish(channel, message))' },
      { file: '— ioredis pub —', method: 'r.publish("techlab:pubsub", message)', note: 'publishes to Redis channel' },
      { file: 'redis.ts', method: 'subscribeToChannel(io) — sub client', note: 'separate ioredis connection listening to channel' },
      { file: 'redis.ts', method: 'sub.on("message", handler)', note: 'receives published message' },
      { file: 'index.ts / Socket.io', method: 'io.emit("redis:message", data)', note: 'broadcasts to ALL browser tabs via WebSocket' },
      { file: 'redis.component.ts', method: 'socket.on("redis:message").subscribe()', note: 'every open tab displays the message in real time' },
    ],

    lambda: [
      { file: 'lambda.component.html', method: '(click)="invokeViaBackend()"', note: 'user clicks Invoke via Backend' },
      { file: 'lambda.component.ts', method: 'invokeViaBackend()', note: 'calls http.post("/api/lambda/invoke", payload)' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'lambda.routes.ts', method: 'POST /invoke handler', note: 'builds InvokeCommand with function name + payload' },
      { file: 'lambda.routes.ts', method: 'lambda.send(new InvokeCommand(...))', note: 'AWS SDK v3 sends signed request to Lambda' },
      { file: '— AWS Lambda —', method: 'function executes', note: 'runs serverless function, returns response payload' },
      { file: 'lambda.routes.ts', method: 'res.json(JSON.parse(result.Payload))', note: 'parses Buffer response and returns to component' },
    ],

    dynamodb: [
      { file: 'dynamodb.component.html', method: '(click)="putItem()"', note: 'user clicks Write to DynamoDB' },
      { file: 'dynamodb.component.ts', method: 'putItem()', note: 'calls http.post("/api/dynamo/put", data)' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'dynamodb.routes.ts', method: 'POST /put handler', note: 'wraps data in DynamoDB attribute type map { S: ... }' },
      { file: 'dynamodb.routes.ts', method: 'dynamo.send(new PutItemCommand(...))', note: 'AWS SDK writes item to DynamoDB table' },
      { file: '— AWS DynamoDB —', method: 'table.put(item)', note: 'item persisted; partition key must match table schema' },
    ],

    s3: [
      { file: 's3.component.html', method: '(change)="onFileSelected()" + (click)="upload()"', note: 'user picks file then clicks Upload' },
      { file: 's3.component.ts', method: 'upload()', note: 'builds FormData, calls http.post("/api/s3/upload", formData)' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token (Content-Type left for browser to set boundary)' },
      { file: 's3.routes.ts', method: 'POST /upload — multer() middleware', note: 'parses multipart/form-data, buffers file in memory' },
      { file: 's3.routes.ts', method: 'verifyToken()', note: 'validates JWT after multer parses the body' },
      { file: 's3.routes.ts', method: 's3.send(new PutObjectCommand(...))', note: 'streams req.file.buffer directly to S3 bucket' },
      { file: '— AWS S3 —', method: 'bucket.put(key, body)', note: 'object stored; key prefixed with timestamp to avoid collisions' },
    ],

    serverSecurityBadError: [
      { file: 'server-security.component.html', method: '(click)="triggerBadError()"', note: 'user clicks "Trigger Bad Error" button on Error Handling tab' },
      { file: 'server-security.component.ts', method: 'triggerBadError()', note: 'calls http.get("/api/server-security/bad-error")' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Authorization: Bearer <token>' },
      { file: 'server-security.routes.ts', method: 'GET /bad-error handler', note: 'throws an error with full stack trace + internal path' },
      { file: 'server-security.routes.ts', method: 'res.status(500).json({ error, stack, path })', note: 'leaks implementation details in response — BAD practice' },
      { file: 'server-security.component.ts', method: 'catchError(err => ...)', note: 'component displays the verbose error — stack trace visible to attacker' },
    ],

    serverSecurityGoodError: [
      { file: 'server-security.component.html', method: '(click)="triggerGoodError()"', note: 'user clicks "Trigger Good Error" button on Error Handling tab' },
      { file: 'server-security.component.ts', method: 'triggerGoodError()', note: 'calls http.get("/api/server-security/good-error")' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'server-security.routes.ts', method: 'GET /good-error handler', note: 'throws same error internally — but catches it before responding' },
      { file: 'server-security.routes.ts', method: 'console.error(err) — server only', note: 'full error logged server-side only (not in response)' },
      { file: 'server-security.routes.ts', method: 'res.status(500).json({ message: "Internal server error" })', note: 'generic response — no stack trace or path leaked — GOOD practice' },
      { file: 'server-security.component.ts', method: 'catchError(err => ...)', note: 'component displays generic message — nothing useful for an attacker' },
    ],

    sqlVulnerable: [
      { file: 'sql-injection.component.html', method: '(click)="runVulnerable()"', note: 'user enters payload and clicks Run Vulnerable Query' },
      { file: 'sql-injection.component.ts', method: 'runVulnerable()', note: 'POST /api/sql-injection/vulnerable with { searchTerm }' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'sql-injection.routes.ts', method: 'POST /vulnerable handler', note: 'builds SQL via string concat: SELECT * FROM users WHERE username = \'${searchTerm}\'' },
      { file: 'sql-injection.routes.ts', method: 'db.prepare(sql).all()', note: 'better-sqlite3 executes the raw string — injection succeeds' },
      { file: 'sql-injection.routes.ts', method: 'res.json({ sql, results, injected })', note: 'returns actual SQL that ran + all matched rows' },
    ],

    sqlSafe: [
      { file: 'sql-injection.component.html', method: '(click)="runSafe()"', note: 'user clicks Run Safe Query with same payload' },
      { file: 'sql-injection.component.ts', method: 'runSafe()', note: 'POST /api/sql-injection/safe with { searchTerm }' },
      { file: 'sql-injection.routes.ts', method: 'POST /safe handler', note: 'builds parameterized query: SELECT * FROM users WHERE username = ?' },
      { file: 'sql-injection.routes.ts', method: 'db.prepare(sql).all(searchTerm)', note: 'better-sqlite3 escapes the value — it is treated as data, never as SQL' },
      { file: 'sql-injection.routes.ts', method: 'res.json({ sql, results, injected: false })', note: 'same input, 0 rows — injection rendered harmless' },
    ],

    sseStats: [
      { file: 'sse.component.html', method: '(click)="connectStats()"', note: 'user clicks Connect on Live Stats tab' },
      { file: 'sse.component.ts', method: 'connectStats()', note: 'new EventSource(apiBaseUrl + "/sse/live-stats")' },
      { file: '— Browser EventSource —', method: 'GET /sse/live-stats — long-lived HTTP', note: 'EventSource cannot send Authorization header — routes are pre-auth' },
      { file: 'index.ts', method: 'app.use("/sse", sseRouter)', note: 'mounted BEFORE verifyToken — no auth required' },
      { file: 'sse.routes.ts', method: 'GET /live-stats handler', note: 'sets Content-Type: text/event-stream, sends retry: 3000' },
      { file: 'sse.routes.ts', method: 'setInterval(() => send(res, null, data), 1000)', note: 'pushes CPU/memory/requests JSON every second' },
      { file: 'sse.routes.ts', method: 'req.on("close", () => clearInterval)', note: 'cleans up when client disconnects or navigates away' },
      { file: 'sse.component.ts', method: 'es.onmessage = (e) => metrics.set(...)', note: 'parses JSON, updates signals, Angular re-renders' },
    ],

    httpCache: [
      { file: 'http-cache.component.html', method: '(click)="fetchWithDirective()"', note: 'user picks a directive and clicks Fetch Resource' },
      { file: 'http-cache.component.ts', method: 'fetchWithDirective()', note: 'GET /api/http-cache/cache-control?directive=max-age (observe: response)' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'http-cache.routes.ts', method: 'GET /cache-control handler', note: 'sets appropriate Cache-Control header based on directive param' },
      { file: 'http-cache.routes.ts', method: 'res.json({ directive, timestamp, value: Math.random() })', note: 'random value changes each miss; same value on cache hit' },
      { file: 'http-cache.component.ts', method: 'fromCache detection', note: 'compares body.value with last request — same value + fast = cache hit' },
    ],

    httpCacheEtag: [
      { file: 'http-cache.component.ts', method: 'fetchWithEtag()', note: 'GET /api/http-cache/etag — sends If-None-Match: "<etag>" on subsequent calls' },
      { file: 'http-cache.routes.ts', method: 'GET /etag handler', note: 'checks req.headers["if-none-match"] against current ETag' },
      { file: 'http-cache.routes.ts', method: 'res.status(304).end()', note: 'if ETag matches: 304 No Content — body skipped entirely' },
      { file: 'http-cache.routes.ts', method: 'res.setHeader("ETag", ...).json(body)', note: 'if ETag changed: 200 with new body and new ETag' },
      { file: 'http-cache.component.ts', method: 'notModified = version unchanged', note: 'browser converts 304→200; component detects by comparing body.version' },
    ],

    messageQueues: [
      { file: 'message-queues.component.html', method: '(click)="addJob()"', note: 'user selects job type and clicks Add Job' },
      { file: 'message-queues.component.ts', method: 'addJob()', note: 'POST /api/mq/add with { type: "email"|"report"|... }' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'mq.routes.ts', method: 'POST /add handler', note: 'queue.add(type, data, { attempts: 3, backoff: exponential })' },
      { file: 'mq.routes.ts', method: 'BullMQ Queue.add()', note: 'job persisted to Redis; assigned ID; state = waiting' },
      { file: 'mq.routes.ts', method: 'Worker — async job processor', note: 'worker runs concurrently (concurrency: 3); picks up waiting jobs' },
      { file: 'mq.routes.ts', method: 'switch(job.name) → await sleep(delay)', note: 'simulates real work; on error → BullMQ retries with exponential backoff' },
      { file: 'message-queues.component.ts', method: 'loadJobs() polling (1.5s)', note: 'GET /api/mq/jobs — polls job states: waiting→active→completed/failed' },
    ],

    observability: [
      { file: 'observability.component.ts', method: 'ngOnInit() → connect()', note: 'component opens EventSource to /metrics/stream on load' },
      { file: 'index.ts', method: 'app.use(metricsMiddleware)', note: 'registered as first middleware — captures every request before auth' },
      { file: 'metrics.middleware.ts', method: 'res.on("finish", recordRequest)', note: 'hooks response finish event; skips /metrics/* to avoid self-loop' },
      { file: 'metrics.ts', method: 'recordRequest(method, path, status, ms)', note: 'normalises path (strips IDs), pushes to 500-entry circular buffer' },
      { file: 'metrics.routes.ts', method: 'GET /metrics/stream — SSE', note: 'pushes getMetrics() every 2 s; mounted before verifyToken like /sse' },
      { file: 'metrics.ts', method: 'getMetrics()', note: 'computes p50/p95/p99 latency, error rate, top routes, 60-bucket timeline' },
      { file: 'observability.component.ts', method: 'es.onmessage → metrics.set(data)', note: 'signals update → Angular re-renders timeline SVG and stat cards' },
    ],

    loadBalancing: [
      { file: 'load-balancing.component.html', method: '(click)="fireRequest()"', note: 'user selects algorithm and clicks Fire Single Request' },
      { file: 'load-balancing.component.ts', method: 'fireRequest()', note: 'GET /api/lb/request?algorithm=round-robin' },
      { file: 'auth.interceptor.ts', method: 'authInterceptor()', note: 'adds Bearer token' },
      { file: 'lb.routes.ts', method: 'GET /request handler', note: 'calls lb-algorithms.ts to pick an upstream from healthy pool' },
      { file: 'lb-algorithms.ts', method: 'roundRobin(healthy)', note: 'cycles rrIndex through healthy upstreams; each algorithm is a pure function' },
      { file: 'lb.routes.ts', method: 'proxyToUpstream(upstream, res)', note: 'Node http.request() to 127.0.0.1:3001/3002/3003 — real HTTP proxy' },
      { file: 'upstream-servers.ts', method: 'http.createServer handler', note: 'real Node HTTP server; tracks connections, simulates delay, returns stats' },
      { file: 'load-balancing.component.ts', method: 'recentResults.update()', note: 'result shows chosenServer; card flashes blue for 600ms' },
    ],

    concurrency: [
      { file: 'concurrency.component.html', method: '(click)="runDemo(\'race\')"', note: 'user clicks Fire Concurrent Transfers (No Lock)' },
      { file: 'concurrency.component.ts', method: 'runDemo("race")', note: 'forkJoin fires N HTTP requests simultaneously — real concurrency' },
      { file: 'concurrency.routes.ts', method: 'POST /race × N concurrent', note: 'each: GET conc:balance → await sleep(80ms) → SET conc:balance' },
      { file: 'concurrency.routes.ts', method: 'sleep(80ms) gap between READ/WRITE', note: 'race window — other requests read stale value during this gap' },
      { file: '— Redis —', method: 'multiple SETs overwrite each other', note: 'all N reads saw same value; all N write the same result — money lost' },
      { file: 'concurrency.routes.ts', method: 'POST /locked — SET NX PX 5000', note: 'atomic SETNX: only one holder; others spin-wait in 20ms loop' },
      { file: 'concurrency.routes.ts', method: 'redis.eval(releaseLua, lockKey, lockValue)', note: 'Lua CAS: check ownership then delete — atomic, cannot interleave' },
      { file: 'concurrency.routes.ts', method: 'POST /optimistic — version CAS loop', note: 'read version; work; write ONLY IF version unchanged; retry on conflict' },
      { file: 'concurrency.component.ts', method: 'isStaleRead(op)', note: 'detects race: multiple ops with same balanceBefore — highlighted red' },
    ],

  };

  // ─── Code snippets ────────────────────────────────────────────────────────
  // Stored as properties so Angular won't parse {{ }} inside them.

  readonly s = {

    // ── Auth ──────────────────────────────────────────────────────────────
    pkceVerifier: `// auth.service.ts — generateCodeVerifier()
private generateCodeVerifier(): string {
  const arr = new Uint8Array(32);
  crypto.getRandomValues(arr);          // fills arr with random bytes
  return btoa(String.fromCharCode(...arr))
    .replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=/g,''); // base64url
}`,

    pkceChallenge: `// auth.service.ts — generateCodeChallenge(verifier)
private async generateCodeChallenge(verifier: string): Promise<string> {
  const data  = new TextEncoder().encode(verifier);
  const hash  = await crypto.subtle.digest('SHA-256', data); // Web Crypto API
  return btoa(String.fromCharCode(...new Uint8Array(hash)))
    .replace(/\\+/g,'-').replace(/\\//g,'_').replace(/=/g,'');
}`,

    pkceLogin: `// auth.service.ts — login()
async login(): Promise<void> {
  const verifier  = this.generateCodeVerifier();
  const challenge = await this.generateCodeChallenge(verifier);
  sessionStorage.setItem('pkce_verifier', verifier); // persists across redirect

  const params = new URLSearchParams({
    response_type:         'code',
    client_id:             environment.cognitoClientId,
    redirect_uri:          environment.cognitoRedirectUri,
    scope:                 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge:        challenge,
  });

  // Hard redirect — browser leaves the Angular SPA entirely
  window.location.href =
    \`https://\${environment.cognitoAuthDomain}/oauth2/authorize?\${params}\`;
}`,

    callbackExchange: `// auth-callback.component.ts — ngOnInit()
ngOnInit(): void {
  this.route.queryParams.pipe(first()).subscribe(params => {
    const code     = params['code'];
    const verifier = sessionStorage.getItem('pkce_verifier') ?? '';
    sessionStorage.removeItem('pkce_verifier');         // one-time use

    this.auth.exchangeCode(code, verifier).subscribe({
      next: () => this.router.navigate(['/']),           // success → home
      error: ()  => this.error = 'Token exchange failed',
    });
  });
}`,

    exchangeCode: `// auth.service.ts — exchangeCode(code, verifier)
exchangeCode(code: string, verifier: string): Observable<void> {
  return this.http
    .get<TokenResponse>(\`/auth/callback?code=\${code}&\` +
      \`redirect_uri=\${environment.cognitoRedirectUri}&\` +
      \`code_verifier=\${verifier}\`)
    .pipe(
      tap(tokens => {
        this.accessToken  = tokens.access_token;
        this.idToken      = tokens.id_token;
        this.tokenExpiry  = Date.now() + tokens.expires_in * 1000;
        this.user         = this.decodeJwt(tokens.id_token); // parse claims
      }),
      map(() => void 0),
    );
}`,

    backendCallback: `// backend/src/routes/auth.routes.ts — GET /auth/callback
router.get('/callback', async (req, res) => {
  const { code, redirect_uri, code_verifier } = req.query;

  // POST to Cognito token endpoint — verifies PKCE challenge server-side
  const body = new URLSearchParams({
    grant_type:    'authorization_code',
    client_id:     config.COGNITO_CLIENT_ID,
    client_secret: config.COGNITO_CLIENT_SECRET,
    redirect_uri:  redirect_uri as string,
    code:          code as string,
    code_verifier: code_verifier as string,
  });

  const resp = await axios.post(config.TOKEN_ENDPOINT, body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  });

  res.json(resp.data); // { access_token, id_token, expires_in, ... }
});`,

    authGuard: `// core/auth/auth.guard.ts
export const authGuard: CanActivateFn = (_route, _state) => {
  const auth = inject(AuthService);
  if (auth.isAuthenticated()) return true; // token present & not expired

  auth.login();  // ← triggers PKCE login flow, returns false to block nav
  return false;
};`,

    interceptor: `// core/http/auth.interceptor.ts
export const authInterceptor: HttpInterceptorFn = (req, next) => {
  const token = inject(AuthService).getAccessToken();
  if (!token) return next(req);  // unauthenticated requests pass through

  // Clone the request and attach the Bearer token
  return next(req.clone({
    setHeaders: { Authorization: \`Bearer \${token}\` },
  }));
};`,

    jwksVerify: `// backend/src/auth/cognito.ts
const JWKS = createRemoteJWKSet(
  new URL(\`https://cognito-idp.\${region}.amazonaws.com/\${poolId}/.well-known/jwks.json\`)
);  // jose fetches & caches the public keys

export async function verifyAccessToken(token: string) {
  const { payload } = await jwtVerify(token, JWKS, {
    issuer:   config.JWT_ISSUER,
    audience: undefined,           // Cognito access tokens have no 'aud'
  });
  if (payload['token_use'] !== 'access') throw new Error('Not an access token');
  return payload;
}`,

    // ── Google Login ────────────────────────────────────────────────────
    googleLogin: `// auth.service.ts — loginWithProvider(provider)
async loginWithProvider(provider: 'Google' | 'GitHub'): Promise<void> {
  const verifier  = this.generateCodeVerifier();
  const challenge = await this.generateCodeChallenge(verifier);
  sessionStorage.setItem('pkce_verifier', verifier);

  const params = new URLSearchParams({
    response_type:         'code',
    client_id:             environment.cognitoClientId,
    redirect_uri:          environment.cognitoRedirectUri,
    scope:                 'openid email profile',
    code_challenge_method: 'S256',
    code_challenge:        challenge,
    identity_provider:     provider,  // ← skips Cognito hosted UI, goes direct
  });

  window.location.href =
    \`https://\${environment.cognitoAuthDomain}/oauth2/authorize?\${params}\`;
}`,

    // ── Protected API call ─────────────────────────────────────────────
    apiCall: `// Any Angular component/service — example
constructor(private http: HttpClient) {}

getMe(): Observable<UserClaims> {
  // authInterceptor automatically adds 'Authorization: Bearer <token>'
  return this.http.get<UserClaims>('/api/me');
}`,

    apiMe: `// backend/src/routes/api.routes.ts — GET /api/me
apiRouter.use(verifyToken); // every route below requires a valid JWT

apiRouter.get('/me', (req: AuthRequest, res) => {
  res.json(req.user);  // req.user = JWT payload attached by verifyToken
});`,

    // ── WebSockets ─────────────────────────────────────────────────────
    wsBackend: `// backend/src/sockets/posts.socket.ts
export function registerPostsSocket(io: Server): void {

  // Auth middleware — runs before any event handler
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next(new Error('No token'));
    try {
      socket.data.user = await verifyAccessToken(token);
      next();
    } catch { next(new Error('Invalid token')); }
  });

  io.on('connection', (socket) => {
    broadcastCount();                  // notify all tabs of new user count

    socket.on('post:request-history', () => {
      socket.emit('post:history', posts.slice(-50)); // last 50 posts
    });

    socket.on('post:submit', (data: { author: string; content: string }) => {
      const post = { id: ++seq, ...data, ts: new Date().toISOString() };
      posts.push(post);
      io.emit('post:new', post);       // broadcast to ALL connected clients
    });

    socket.on('disconnect', () => broadcastCount());
  });
}`,

    wsService: `// core/socket/socket.service.ts
connect(token: string): void {
  this.socket = io(environment.apiBaseUrl, {
    auth: { token },     // sent in handshake — verified by io.use() middleware
    transports: ['websocket', 'polling'],
  });
}

// Returns an Observable that emits whenever the named event fires
on<T>(event: string): Observable<T> {
  return new Observable(observer => {
    this.socket?.on(event, (data: T) => observer.next(data));
  });
}

emit(event: string, data: unknown): void {
  this.socket?.emit(event, data);
}`,

    wsComponent: `// features/websockets/dashboard/dashboard.component.ts
ngOnInit(): void {
  const token = this.auth.getAccessToken() ?? '';
  this.socket.connect(token);               // open WS connection

  // Request message history once connected
  this.socket.emit('post:request-history', {});

  // Subscribe to incoming events as Observables
  this.socket.on<Post[]>('post:history').pipe(takeUntilDestroyed(this.dr))
    .subscribe(posts => this.posts = posts);

  this.socket.on<Post>('post:new').pipe(takeUntilDestroyed(this.dr))
    .subscribe(post => this.posts = [...this.posts, post]);
}

submit(): void {
  this.socket.emit('post:submit', { author: this.author, content: this.content });
  this.content = '';
}`,

    // ── GraphQL ────────────────────────────────────────────────────────
    graphqlSchema: `// backend/src/graphql/schema.ts (simplified)
export const typeDefs = \`
  type Post { id: ID! author: String! content: String! ts: String! }
  type Query   { posts: [Post!]! post(id: ID!): Post }
  type Mutation { createPost(author: String!, content: String!): Post! }
\`;

export const resolvers = {
  Query: {
    posts: () => db.all(),
    post:  (_: unknown, { id }: { id: string }) => db.find(id),
  },
  Mutation: {
    createPost: (_: unknown, args: { author: string; content: string }) => {
      const post = { id: uuid(), ...args, ts: new Date().toISOString() };
      db.save(post);
      return post;
    },
  },
};`,

    graphqlHandler: `// backend/src/index.ts — mount graphql-http handler
import { createHandler } from 'graphql-http/lib/use/express';
import { schema } from './graphql/schema';

// Single endpoint — POST /graphql  (auth-protected via verifyToken)
app.use('/graphql', verifyToken, createHandler({ schema }));`,

    graphqlFrontend: `// features/graphql/graphql.component.ts
runQuery(): void {
  this.loading = true;
  this.http.post<{ data: unknown; errors?: unknown[] }>(
    '/graphql',
    { query: this.query, variables: this.variables },
    // authInterceptor adds Bearer token automatically
  ).subscribe({
    next:  r => { this.result = r.data;   this.loading = false; },
    error: e => { this.result = e.message; this.loading = false; },
  });
}`,

    // ── Web Push ────────────────────────────────────────────────────────
    swPush: `// frontend/src/sw.js — service worker push handler
self.addEventListener('push', event => {
  const data = event.data?.json() ?? {};
  // Show notification even if page is not focused
  event.waitUntil(
    self.registration.showNotification(data.title ?? 'Tech Lab', {
      body: data.body,
      icon: '/favicon.ico',
    })
  );
});`,

    pushSubscribe: `// features/push/push.component.ts — subscribe()
async subscribe(): Promise<void> {
  const sw  = await navigator.serviceWorker.ready;
  const sub = await sw.pushManager.subscribe({
    userVisibleOnly:      true,
    applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY),
    // browser verifies VAPID key — only our backend can send to this endpoint
  });
  // Send subscription (endpoint + keys) to backend for storage
  await this.http.post('/api/push/subscribe', sub).toPromise();
  this.subscribed = true;
}`,

    pushSend: `// backend/src/routes/push.routes.ts — POST /api/push/send
router.post('/send', verifyToken, async (req, res) => {
  const { title, body } = req.body;
  const sub = getStoredSubscription(req.user.sub); // look up by user id

  await webpush.sendNotification(
    sub,
    JSON.stringify({ title, body }),
    { vapidDetails: { subject: 'mailto:admin@techlab.dev',
                      publicKey:  VAPID_PUBLIC,
                      privateKey: VAPID_PRIVATE } }
  );
  // webpush signs the payload with VAPID private key → browser verifies
  res.json({ sent: true });
});`,

    // ── Redis ──────────────────────────────────────────────────────────
    redisClient: `// backend/src/lib/redis.ts
import Redis from 'ioredis';
let _client: Redis | null = null;

export function getRedisClient(): Redis {
  if (!_client) {
    _client = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
    _client.on('error', err => console.error('[Redis]', err.message));
  }
  return _client;
}`,

    redisWithTimeout: `// backend/src/lib/redis.ts — withRedis(fn)
// Wraps any Redis operation with a 3-second timeout.
// Returns 503 if Redis is unreachable rather than hanging the request.
export async function withRedis<T>(
  fn: (client: Redis) => Promise<T>,
): Promise<T> {
  const timeout = new Promise<never>((_, reject) =>
    setTimeout(() => reject(new Error('Redis timeout')), 3000)
  );
  return Promise.race([fn(getRedisClient()), timeout]);
}`,

    redisRoute: `// backend/src/routes/redis.routes.ts — POST /api/redis/set
router.post('/set', async (req, res) => {
  const { key, value, ttl } = req.body;
  await withRedis(r =>
    ttl ? r.set(key, value, 'EX', ttl)  // EX = expiry in seconds
         : r.set(key, value)
  );
  res.json({ ok: true });
});`,

    redisPubSub: `// backend/src/lib/redis.ts — subscribeToChannel(io)
// Subscribes a *separate* Redis connection to 'techlab:pubsub'
// and relays every message to all Socket.io clients.
export function subscribeToChannel(io: Server): void {
  const sub = new Redis(process.env['REDIS_URL'] ?? 'redis://localhost:6379');
  sub.subscribe('techlab:pubsub');
  sub.on('message', (_channel, message) => {
    io.emit('redis:message', { message, ts: new Date().toISOString() });
  });
}`,

    // ── Adding a new feature ───────────────────────────────────────────
    newFeatureRoute: `// 1. backend/src/routes/my-feature.routes.ts
import { Router } from 'express';
export const myFeatureRouter = Router();
myFeatureRouter.get('/hello', (req, res) => res.json({ hello: 'world' }));

// 2. Register in backend/src/routes/api.routes.ts
import { myFeatureRouter } from './my-feature.routes';
apiRouter.use('/my-feature', myFeatureRouter);`,

    newFeatureAngular: `// 3. frontend/src/features/my-feature/my-feature.routes.ts
export const MY_FEATURE_ROUTES: Routes = [
  { path: '', loadComponent: () =>
      import('./my-feature.component').then(m => m.MyFeatureComponent) }
];

// 4. frontend/src/app.routes.ts — add lazy route
{
  path: 'my-feature',
  title: 'My Feature — Tech Lab',
  canActivate: [authGuard],
  loadChildren: () => import('./features/my-feature/my-feature.routes')
                        .then(m => m.MY_FEATURE_ROUTES),
}`,

    newFeatureSidebar: `// 5. shared/components/sidebar/sidebar.component.ts
// Find the right group object and add your item:
{ label: 'My Feature', route: '/my-feature', icon: '✨' }

// 6. shared/data/features.data.ts — adds a card to the home page
{
  title:       'My Feature',
  description: 'One sentence explaining what this demo teaches.',
  route:       '/my-feature',
  icon:        '✨',
  tags:        ['Tag1', 'Tag2'],
  group:       'GroupName',
}`,

    // ── AWS ────────────────────────────────────────────────────────────
    lambdaInvoke: `// backend/src/routes/lambda.routes.ts — POST /api/lambda/invoke
import { LambdaClient, InvokeCommand } from '@aws-sdk/client-lambda';
const lambda = new LambdaClient({ region: 'eu-north-1' });

router.post('/invoke', verifyToken, async (req, res) => {
  const command = new InvokeCommand({
    FunctionName: process.env['LAMBDA_FUNCTION_NAME'],
    Payload:      Buffer.from(JSON.stringify(req.body)),
  });
  const result = await lambda.send(command);
  res.json(JSON.parse(Buffer.from(result.Payload!).toString()));
});`,

    dynamoWrite: `// backend/src/routes/dynamodb.routes.ts — POST /api/dynamo/put
import { DynamoDBClient, PutItemCommand } from '@aws-sdk/client-dynamodb';
const dynamo = new DynamoDBClient({ region: 'eu-north-1' });

router.post('/put', verifyToken, async (req, res) => {
  await dynamo.send(new PutItemCommand({
    TableName: process.env['DYNAMO_TABLE'],
    Item: {
      pk:        { S: req.body.pk },
      createdAt: { S: new Date().toISOString() },
      data:      { S: JSON.stringify(req.body.data) },
    },
  }));
  res.json({ ok: true });
});`,

    s3Upload: `// backend/src/routes/s3.routes.ts — POST /api/s3/upload (via multer)
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
const s3 = new S3Client({ region: 'eu-north-1' });

router.post('/upload', verifyToken, upload.single('file'), async (req, res) => {
  await s3.send(new PutObjectCommand({
    Bucket: process.env['S3_BUCKET'],
    Key:    \`uploads/\${Date.now()}-\${req.file!.originalname}\`,
    Body:   req.file!.buffer,
    ContentType: req.file!.mimetype,
  }));
  res.json({ ok: true });
});`,

    // ── Error handling ─────────────────────────────────────────────────
    errorHandler: `// backend/src/index.ts — global error handler (last middleware)
// express-async-errors patches Router so thrown errors propagate here
app.use((err: Error, _req: Request, res: Response, _next: NextFunction) => {
  console.error('[Error]', err.message);

  if (err.message === 'Unauthorized' || err.message === 'No token')
    return res.status(401).json({ error: 'Unauthorized' });

  if (err.message === 'Redis timeout')
    return res.status(503).json({ error: 'Redis unavailable' });

  res.status(500).json({ error: 'Internal server error' });
});`,

    angularError: `// Angular component — pattern for HTTP error handling
this.http.get('/api/some-endpoint').subscribe({
  next:  data  => this.result = data,
  error: (err: HttpErrorResponse) => {
    if (err.status === 401) this.auth.login();      // session expired
    else if (err.status === 503) this.offline = true; // dependency down
    else this.errorMsg = err.error?.error ?? 'Unknown error';
  },
});`,
  };

  constructor(
    private notificationService: NotificationService
  ) { }

  ngOnInit() {
    this.notificationService.requestPermission();
    this.notificationService.listenForegroundMessages();
  }

  ngAfterViewInit(): void {
    this.observer = new IntersectionObserver(
      entries => {
        const visible = entries.filter(e => e.isIntersecting);
        if (visible.length > 0) {
          // pick the entry nearest the top of the viewport
          const topEntry = visible.reduce((prev, curr) =>
            curr.boundingClientRect.top < prev.boundingClientRect.top ? curr : prev
          );
          this.activeId.set(topEntry.target.id);
        }
      },
      { rootMargin: '-5% 0px -80% 0px', threshold: 0 }
    );

    document.querySelectorAll('section[id]').forEach(el => {
      this.observer!.observe(el);
    });
  }

  ngOnDestroy(): void {
    this.observer?.disconnect();
  }

  scrollTo(id: string): void {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    this.activeId.set(id);
  }

  toggleToc(): void {
    this.tocOpen.update(v => !v);
  }

  isActive(id: string): boolean {
    return this.activeId() === id;
  }
}
