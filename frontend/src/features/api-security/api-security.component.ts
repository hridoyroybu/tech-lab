import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';

interface SecurityPractice {
  id: number;
  title: string;
  emoji: string;
  badLabel: string;
  goodLabel: string;
  badDescription: string;
  goodDescription: string;
  badCode: string;
  goodCode: string;
}

@Component({
  selector: 'app-api-security',
  standalone: true,
  imports: [CommonModule, PlainIntroComponent],
  templateUrl: './api-security.component.html',
  styleUrl: './api-security.component.scss',
})
export class ApiSecurityComponent {
  showGood: Record<number, boolean> = {};

  toggle(id: number): void {
    this.showGood[id] = !this.showGood[id];
  }

  isGood(id: number): boolean {
    return !!this.showGood[id];
  }

  readonly practices: SecurityPractice[] = [
    {
      id: 1,
      title: 'Authentication',
      emoji: '🔑',
      badLabel: 'API key in URL',
      goodLabel: 'Bearer token in header',
      badDescription: 'API keys in the URL become part of the address itself. They can leak through browser history, screenshots, analytics, reverse-proxy logs, CDN logs, Referer headers, monitoring tools, and copied support tickets.',
      goodDescription: 'Put credentials in the Authorization header and validate them on every protected route. Headers are not shown in the address bar, are less likely to be logged accidentally, and map cleanly to bearer tokens, JWTs, OAuth access tokens, and short-lived session credentials.',
      badCode: `// ❌ API key in URL — logged everywhere
GET /api/users?api_key=secret_key_abc123
Host: api.example.com

// This URL appears in:
// - Server access logs
// - Browser history
// - CDN / proxy logs
// - Referrer headers to third parties
// - Web analytics tools`,
      goodCode: `// ✅ Bearer token in Authorization header
GET /api/users
Host: api.example.com
Authorization: Bearer eyJhbGciOiJSUzI1NiJ9...

// Server-side validation
const token = req.headers.authorization?.split(' ')[1];
if (!token) return res.status(401).json({ error: 'Unauthorized' });
const payload = jwt.verify(token, publicKey);`,
    },
    {
      id: 2,
      title: 'Input Validation',
      emoji: '🛡️',
      badLabel: 'No validation',
      goodLabel: 'Schema validation with Zod',
      badDescription: 'Without validation, the server lets unknown data shape the program: missing fields, wrong types, negative quantities, impossible dates, oversized payloads, script tags, SQL fragments, or values the UI never intended to send.',
      goodDescription: 'Validate at the API boundary with a typed schema, then let the rest of the code trust the parsed result. Reject invalid input with a clear 400 response before it reaches business logic, queues, file storage, or the database.',
      badCode: `// ❌ No validation — trusts req.body entirely
app.post('/api/orders', async (req, res) => {
  const { userId, productId, quantity, price } = req.body;
  // quantity could be -1000
  // price could be 0
  // userId could be a SQL injection string
  // productId could be undefined
  await db.createOrder({ userId, productId, quantity, price });
  res.json({ success: true });
});`,
      goodCode: `// ✅ Zod schema validation at the boundary
import { z } from 'zod';

const OrderSchema = z.object({
  userId: z.string().uuid(),
  productId: z.string().uuid(),
  quantity: z.number().int().min(1).max(100),
  price: z.number().positive(),
});

app.post('/api/orders', async (req, res) => {
  const result = OrderSchema.safeParse(req.body);
  if (!result.success) {
    return res.status(400).json({ errors: result.error.flatten() });
  }
  const { userId, productId, quantity, price } = result.data;
  await db.createOrder({ userId, productId, quantity, price });
  res.json({ success: true });
});`,
    },
    {
      id: 3,
      title: 'Error Messages',
      emoji: '⚠️',
      badLabel: 'Verbose errors',
      goodLabel: 'Generic safe errors',
      badDescription: 'Verbose errors teach attackers how the system is built. Stack traces reveal framework versions, file paths show deployment layout, SQL errors expose table names, and config dumps can leak hostnames or secrets.',
      goodDescription: 'Return a generic, user-safe message and a trace ID. Log the full error server-side with request context so engineers can debug the exact failure without publishing internals to every caller.',
      badCode: `// ❌ Leaks internals to the client
app.use((err, req, res, next) => {
  res.status(500).json({
    error: err.message,
    // Exposes: DB host, port, credentials
    // Exposes: file paths, line numbers
    // Exposes: SQL queries (possible injection hints)
    // Exposes: internal service names
    stack: err.stack,
    query: err.query,
    config: { host: '10.0.0.5', user: 'admin' },
  });
});`,
      goodCode: `// ✅ Generic response + structured server-side logging
import { randomUUID } from 'crypto';

app.use((err, req, res, next) => {
  const traceId = randomUUID();

  // Full details logged server-side only
  logger.error({ traceId, err, url: req.url, userId: req.user?.id });

  // Client gets nothing useful to an attacker
  res.status(500).json({
    error: 'An unexpected error occurred.',
    traceId, // engineers can look up full details
  });
});`,
    },
    {
      id: 4,
      title: 'Rate Limiting',
      emoji: '🚦',
      badLabel: 'No rate limiting',
      goodLabel: 'Token bucket per IP',
      badDescription: 'Without rate limiting, one script can hammer expensive endpoints, fill logs, exhaust database connections, burn third-party API quotas, or brute-force login, OTP, password reset, and invitation flows.',
      goodDescription: 'Apply limits in layers: CDN or load balancer for broad abuse, app-level limits for user-aware rules, and stricter policies on auth and write-heavy endpoints. Include Retry-After so good clients know when to back off.',
      badCode: `// ❌ No rate limiting — open to abuse
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await db.findUser(email);
  const valid = await bcrypt.compare(password, user.passwordHash);
  // An attacker can try millions of passwords
  // No throttling, no lockout
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: generateToken(user) });
});`,
      goodCode: `// ✅ Rate limiting with express-rate-limit
import rateLimit from 'express-rate-limit';

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,                   // 10 attempts per IP per window
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Try again in 15 minutes.' },
  skipSuccessfulRequests: true,
});

app.post('/api/login', loginLimiter, async (req, res) => {
  // Now limited to 10 failed attempts per IP
  const { email, password } = req.body;
  // ... auth logic
});`,
    },
    {
      id: 5,
      title: 'CORS Configuration',
      emoji: '🌐',
      badLabel: 'Wildcard CORS',
      goodLabel: 'Explicit origin whitelist',
      badDescription: 'A wildcard CORS policy says any website may read responses from this API in a browser. With credentials:true the browser rejects the combination, but without credentials it can still expose public-looking endpoints that accidentally return user-specific data.',
      goodDescription: 'Use an explicit allowlist of trusted frontend origins and return the exact matching origin. Treat CORS as browser read-permission, not authentication. Sensitive APIs still need auth, authorization, CSRF protection when cookie-based, and audit logging.',
      badCode: `// ❌ Wildcard CORS — allows any origin
app.use(cors({
  origin: '*',
  credentials: true, // ← browsers reject this combination
  // But even '*' without credentials lets any site
  // make requests and read your API responses
}));

// This means: evil.com can fetch /api/users
// and read the JSON response in their JavaScript`,
      goodCode: `// ✅ Explicit origin whitelist
const ALLOWED_ORIGINS = [
  'https://app.example.com',
  'https://admin.example.com',
  process.env.NODE_ENV === 'development'
    ? 'http://localhost:4200'
    : null,
].filter(Boolean);

app.use(cors({
  origin: (origin, callback) => {
    if (!origin || ALLOWED_ORIGINS.includes(origin)) {
      callback(null, true);
    } else {
      callback(new Error('Not allowed by CORS'));
    }
  },
  credentials: true,
}));`,
    },
    {
      id: 6,
      title: 'HTTPS Enforcement',
      emoji: '🔒',
      badLabel: 'Serving over HTTP',
      goodLabel: 'HTTPS + HSTS enforced',
      badDescription: 'Plain HTTP sends request paths, headers, cookies, tokens, passwords, and response bodies in readable text. Anyone on the path can inspect, replay, or modify traffic, including login pages and JavaScript bundles.',
      goodDescription: 'Serve production traffic only over HTTPS, redirect HTTP to HTTPS, and send HSTS after you are confident the HTTPS setup is stable. TLS protects confidentiality, integrity, and server identity; HSTS prevents future downgrade attempts.',
      badCode: `// ❌ Serving over plain HTTP
// Node.js HTTP server — all traffic in plaintext
const http = require('http');
http.createServer(app).listen(3000);

// In the clear on the network:
// POST /api/login HTTP/1.1
// Content-Type: application/json
//
// {"email":"user@ex.com","password":"hunter2"}
//
// Anyone with tcpdump/Wireshark on the path sees this`,
      goodCode: `// ✅ HTTPS + HSTS + HTTP redirect
import https from 'https';
import fs from 'fs';

// Redirect HTTP to HTTPS
const httpApp = express();
httpApp.use((req, res) => {
  res.redirect(301, 'https://' + req.headers.host + req.url);
});
httpApp.listen(80);

// HTTPS server with TLS certificates
const httpsServer = https.createServer({
  key: fs.readFileSync('/etc/ssl/private.key'),
  cert: fs.readFileSync('/etc/ssl/cert.pem'),
}, app);
httpsServer.listen(443);

// HSTS header — browsers always use HTTPS for 1 year
app.use((req, res, next) => {
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains; preload'
  );
  next();
});`,
    },
  ];
}
