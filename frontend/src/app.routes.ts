import { Routes } from '@angular/router';
import { authGuard } from './core/auth/auth.guard';
import { AuthCallbackComponent } from './core/auth/auth-callback.component';
import { withBackendGuard } from './core/config/backend.guard';

// withBackendGuard: online (no backend) the pages that need it go to /local-only.
export const routes: Routes = withBackendGuard([
  {
    path: '',
    title: 'Tech Lab',
    loadComponent: () => import('./features/home/home.component').then(m => m.HomeComponent),
  },
  { path: 'callback', title: 'Signing in… — Tech Lab', component: AuthCallbackComponent },
  {
    path: 'local-only',
    title: 'Runs locally — Tech Lab',
    loadComponent: () => import('./features/local-only/local-only.component').then(m => m.LocalOnlyComponent),
  },
  {
    path: 'dev-guide',
    title: 'Developer Guide — Tech Lab',
    loadChildren: () => import('./features/dev-guide/dev-guide.routes').then(m => m.DEV_GUIDE_ROUTES),
  },

  // ── Frontend ──────────────────────────────────────────
  {
    path: 'a11y',
    title: 'Accessibility — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/a11y/a11y.routes').then(m => m.A11Y_ROUTES),
  },
  {
    path: 'debounce',
    title: 'Debounce & Throttle — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/debounce/debounce.routes').then(m => m.DEBOUNCE_ROUTES),
  },

  {
    path: 'event-loop',
    title: 'Event Loop — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/event-loop/event-loop.routes').then(m => m.EVENT_LOOP_ROUTES),
  },
  {
    path: 'web-workers',
    title: 'Web Workers — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/web-workers/web-workers.routes').then(m => m.WEB_WORKERS_ROUTES),
  },
  {
    path: 'memory-leaks',
    title: 'Memory Leaks — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/memory-leaks/memory-leaks.routes').then(m => m.MEMORY_LEAKS_ROUTES),
  },

  // ── Frontend (auth / tokens / browser APIs) ──────────
  {
    path: 'storage',
    title: 'Browser Storage — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/storage/storage.routes').then(m => m.STORAGE_ROUTES),
  },
  {
    path: 'jwt',
    title: 'JWT Inspector — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/jwt/jwt.routes').then(m => m.JWT_ROUTES),
  },

  {
    path: 'rate-limit',
    title: 'Rate Limiting — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/rate-limit/rate-limit.routes').then(m => m.RATE_LIMIT_ROUTES),
  },

  // ── Networking ────────────────────────────────────────
  {
    path: 'http',
    title: 'HTTP & HTTPS — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/http/http.routes').then(m => m.HTTP_ROUTES),
  },
  {
    path: 'http-versions',
    redirectTo: 'http',
    pathMatch: 'full',
  },
  {
    path: 'http-inspector',
    redirectTo: 'http',
    pathMatch: 'full',
  },
  {
    path: 'http-cache',
    redirectTo: 'http',
    pathMatch: 'full',
  },
  {
    path: 'dns-tls',
    title: 'DNS + TLS — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/dns-tls/dns-tls.routes').then(m => m.DNS_TLS_ROUTES),
  },
  {
    path: 'push',
    title: 'Web Push — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/push/push.routes').then(m => m.PUSH_ROUTES),
  },
  {
    path: 'websockets',
    title: 'WebSockets — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/websockets/websockets.routes').then(m => m.WS_ROUTES),
  },
  {
    path: 'graphql',
    title: 'GraphQL — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/graphql/graphql.routes').then(m => m.GRAPHQL_ROUTES),
  },
  {
    path: 'sse',
    title: 'Server-Sent Events — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/sse/sse.routes').then(m => m.SSE_ROUTES),
  },

  // ── Caching ───────────────────────────────────────────
  {
    path: 'redis',
    title: 'Redis — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/redis/redis.routes').then(m => m.REDIS_ROUTES),
  },

  // ── Backend Patterns ──────────────────────────────────
  {
    path: 'message-queues',
    title: 'Message Queues — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/message-queues/message-queues.routes').then(m => m.MESSAGE_QUEUE_ROUTES),
  },
  {
    path: 'observability',
    title: 'Observability — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/observability/observability.routes').then(m => m.OBSERVABILITY_ROUTES),
  },
  {
    path: 'load-balancing',
    title: 'Load Balancing — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/load-balancing/load-balancing.routes').then(m => m.LOAD_BALANCING_ROUTES),
  },
  {
    path: 'concurrency',
    title: 'Concurrency & Distributed Locks — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/concurrency/concurrency.routes').then(m => m.CONCURRENCY_ROUTES),
  },

  // ── Web Security ──────────────────────────────────────
  {
    path: 'internet',
    title: 'How the Internet Works — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/internet/internet.routes').then(m => m.INTERNET_ROUTES),
  },
  {
    path: 'browser',
    title: 'How Browsers Work — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/browser/browser-engine.routes').then(m => m.BROWSER_ENGINE_ROUTES),
  },
  {
    path: 'server-security',
    title: 'Server Security — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/server-security/server-security.routes').then(m => m.SERVER_SECURITY_ROUTES),
  },
  {
    path: 'api-security',
    title: 'API Security — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/api-security/api-security.routes').then(m => m.API_SECURITY_ROUTES),
  },
  {
    path: 'hashing',
    title: 'Hashing Algorithms — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/hashing/hashing.routes').then(m => m.HASHING_ROUTES),
  },
  {
    path: 'cors',
    title: 'CORS — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/cors/cors.routes').then(m => m.CORS_ROUTES),
  },
  {
    path: 'sql-injection',
    title: 'SQL Injection — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/sql-injection/sql-injection.routes').then(m => m.SQL_INJECTION_ROUTES),
  },

  {
    path: 'indexing',
    title: 'Database Indexing — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/indexing/indexing.routes').then(m => m.INDEXING_ROUTES),
  },

  // ── Database ──────────────────────────────────────────────
  {
    path: 'n-plus-one',
    title: 'N+1 Problem — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/n-plus-one/n-plus-one.routes').then(m => m.N_PLUS_ONE_ROUTES),
  },
  {
    path: 'acid',
    title: 'ACID Transactions — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/acid/acid.routes').then(m => m.ACID_ROUTES),
  },
  {
    path: 'normalization',
    title: 'Normalization — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/normalization/normalization.routes').then(m => m.NORMALIZATION_ROUTES),
  },
  {
    path: 'inventory-hub',
    title: 'Inventory Hub — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/inventory-hub/inventory-hub.routes').then(m => m.INVENTORY_HUB_ROUTES),
  },
  {
    path: 'orm-lab',
    title: 'ORM With Prisma Concepts — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/orm-lab/orm-lab.routes').then(m => m.ORM_LAB_ROUTES),
  },

  {
    path: 'solid',
    title: 'Design Principles: SOLID, KISS, YAGNI — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/solid/solid.routes').then(m => m.SOLID_ROUTES),
  },

  // ── Architecture ──────────────────────────────────────
  {
    path: 'low-level-design',
    title: 'Low Level Design — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/low-level-design/low-level-design.routes').then(m => m.LOW_LEVEL_DESIGN_ROUTES),
  },
  {
    path: 'patterns',
    title: 'MVC, MVP, MVVM — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/patterns/patterns.routes').then(m => m.PATTERNS_ROUTES),
  },
  {
    path: 'design-patterns',
    title: 'GoF Design Patterns — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/design-patterns/design-patterns.routes').then(m => m.DESIGN_PATTERNS_ROUTES),
  },

  // ── Cloud ─────────────────────────────────────────────
  {
    path: 'lambda',
    title: 'Lambda — Tech Lab',
    canActivate: [authGuard],
    loadChildren: () => import('./features/lambda/lambda.routes').then(m => m.LAMBDA_ROUTES),
  },
  {
    path: 'dynamodb',
    title: 'DynamoDB — Tech Lab',
    canActivate: [authGuard],
    loadComponent: () => import('./features/aws/dynamodb/dynamodb.component').then(m => m.DynamoDBComponent),
  },
  {
    path: 's3',
    title: 'S3 Upload — Tech Lab',
    canActivate: [authGuard],
    loadComponent: () => import('./features/aws/s3/s3.component').then(m => m.S3Component),
  },

  // ── DataFlowHub ─────────────────────────────────────────
  {
    path: 'dataflow-hub',
    title: 'DataFlowHub',
    canActivate: [authGuard],
    loadChildren: () => import('./features/dataflow-hub/dataflow-hub.routes').then(m => m.DATAFLOW_HUB_ROUTES),
  },

  // ── Scale Hub (sharding, payments, LB, events) ──────────
  {
    path: 'scale-hub',
    title: 'Scale Hub',
    canActivate: [authGuard],
    loadChildren: () => import('./features/scale-hub/scale-hub.routes').then(m => m.SCALE_HUB_ROUTES),
  },

  {
    path: '**',
    title: '404 — Tech Lab',
    loadComponent: () => import('./features/not-found/not-found.component').then(m => m.NotFoundComponent),
  },
]);
