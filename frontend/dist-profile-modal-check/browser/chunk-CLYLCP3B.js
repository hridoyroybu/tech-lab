import{Aa as p,Ha as v,O as a,aa as y,ca as w,ea as c,ga as x,ja as C,ka as S,l as f,la as o,ma as i,na as P,oa as _,ob as T,pa as h,qa as l,t as g,u as m,ya as r,za as b}from"./chunk-MBLZB6XS.js";import"./chunk-EH2LGOXC.js";import"./chunk-YDOPGCYI.js";import"./chunk-LV7Y7JYD.js";var k=(n,s)=>s.id;function O(n,s){n&1&&r(0," \u2705 Good ")}function I(n,s){n&1&&r(0," \u274C Bad ")}function M(n,s){if(n&1){let e=_();o(0,"div",5)(1,"div",6)(2,"div",7)(3,"span",8),r(4),i(),o(5,"h3",9),r(6),i()(),o(7,"button",10),h("click",function(){let d=g(e).$implicit,u=l();return m(u.toggle(d.id))}),y(8,O,1,0)(9,I,1,0),i()(),o(10,"p",11),r(11),i(),o(12,"div",12)(13,"span",13),r(14),i(),o(15,"button",14),h("click",function(){let d=g(e).$implicit,u=l();return m(u.toggle(d.id))}),r(16),i()(),o(17,"pre",15),P(18,"code",16),i()()}if(n&2){let e=s.$implicit,t=l();c("showing-good",t.isGood(e.id)),a(4),b(e.emoji),a(2),b(e.title),a(),c("good-pill",t.isGood(e.id))("bad-pill",!t.isGood(e.id)),a(),x(8,t.isGood(e.id)?8:9),a(3),p(" ",t.isGood(e.id)?e.goodDescription:e.badDescription," "),a(2),c("bad-label",!t.isGood(e.id))("good-label",t.isGood(e.id)),a(),p(" ",t.isGood(e.id)?"\u2705 "+e.goodLabel:"\u274C "+e.badLabel," "),a(2),p(" ",t.isGood(e.id)?"Show bad example":"Show good example"," \u2192 "),a(2),w("textContent",t.isGood(e.id)?e.goodCode:e.badCode)}}var L=(()=>{class n{constructor(){this.showGood={},this.practices=[{id:1,title:"Authentication",emoji:"\u{1F511}",badLabel:"API key in URL",goodLabel:"Bearer token in header",badDescription:"API keys in the URL are logged by proxies, CDNs, browser history, and server access logs \u2014 exposing your credentials anywhere the request travels.",goodDescription:"The Authorization header is not logged by default, is not stored in browser history, and is stripped by most intermediaries before logging.",badCode:`// \u274C API key in URL \u2014 logged everywhere
GET /api/users?api_key=secret_key_abc123
Host: api.example.com

// This URL appears in:
// - Server access logs
// - Browser history
// - CDN / proxy logs
// - Referrer headers to third parties
// - Web analytics tools`,goodCode:`// \u2705 Bearer token in Authorization header
GET /api/users
Host: api.example.com
Authorization: Bearer eyJhbGciOiJSUzI1NiJ9...

// Server-side validation
const token = req.headers.authorization?.split(' ')[1];
if (!token) return res.status(401).json({ error: 'Unauthorized' });
const payload = jwt.verify(token, publicKey);`},{id:2,title:"Input Validation",emoji:"\u{1F6E1}\uFE0F",badLabel:"No validation",goodLabel:"Schema validation with Zod",badDescription:"Without validation, any data reaches your business logic: missing required fields, wrong types, negative prices, SQL injection strings, or gigabyte payloads.",goodDescription:"Validate at the API boundary with a typed schema. Reject invalid input immediately with a 400 \u2014 before it touches your database or business logic.",badCode:`// \u274C No validation \u2014 trusts req.body entirely
app.post('/api/orders', async (req, res) => {
  const { userId, productId, quantity, price } = req.body;
  // quantity could be -1000
  // price could be 0
  // userId could be a SQL injection string
  // productId could be undefined
  await db.createOrder({ userId, productId, quantity, price });
  res.json({ success: true });
});`,goodCode:`// \u2705 Zod schema validation at the boundary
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
});`},{id:3,title:"Error Messages",emoji:"\u26A0\uFE0F",badLabel:"Verbose errors",goodLabel:"Generic safe errors",badDescription:"Stack traces, SQL queries, file paths, and internal IPs are a reconnaissance gift to attackers \u2014 they learn your tech stack, database schema, and infrastructure topology.",goodDescription:"Return a generic message to the client. Log the full error server-side (with a trace ID), so engineers can debug without exposing internals.",badCode:`// \u274C Leaks internals to the client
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
});`,goodCode:`// \u2705 Generic response + structured server-side logging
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
});`},{id:4,title:"Rate Limiting",emoji:"\u{1F6A6}",badLabel:"No rate limiting",goodLabel:"Token bucket per IP",badDescription:"Without rate limiting, a single client can exhaust your server, database connections, or third-party API quotas. Enables brute-force attacks on auth endpoints.",goodDescription:"Apply rate limits at the edge (CDN/load balancer) and in your app. Use stricter limits on sensitive endpoints (login, password reset, OTP).",badCode:`// \u274C No rate limiting \u2014 open to abuse
app.post('/api/login', async (req, res) => {
  const { email, password } = req.body;
  const user = await db.findUser(email);
  const valid = await bcrypt.compare(password, user.passwordHash);
  // An attacker can try millions of passwords
  // No throttling, no lockout
  if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
  res.json({ token: generateToken(user) });
});`,goodCode:`// \u2705 Rate limiting with express-rate-limit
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
});`},{id:5,title:"CORS Configuration",emoji:"\u{1F310}",badLabel:"Wildcard CORS",goodLabel:"Explicit origin whitelist",badDescription:"Access-Control-Allow-Origin: * with credentials:true is rejected by browsers \u2014 but even without credentials, a wildcard allows any origin to read your API responses, including private data.",goodDescription:"Maintain an explicit allowlist of trusted origins. Only set credentials:true for origins that actually need cookies or auth headers.",badCode:`// \u274C Wildcard CORS \u2014 allows any origin
app.use(cors({
  origin: '*',
  credentials: true, // \u2190 browsers reject this combination
  // But even '*' without credentials lets any site
  // make requests and read your API responses
}));

// This means: evil.com can fetch /api/users
// and read the JSON response in their JavaScript`,goodCode:`// \u2705 Explicit origin whitelist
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
}));`},{id:6,title:"HTTPS Enforcement",emoji:"\u{1F512}",badLabel:"Serving over HTTP",goodLabel:"HTTPS + HSTS enforced",badDescription:"HTTP sends all data \u2014 including tokens, passwords, and personal info \u2014 in plaintext. Anyone on the same network (coffee shop Wi-Fi, ISP, VPN exit node) can read and modify it.",goodDescription:"Serve only over HTTPS. Add HSTS so browsers remember to always use HTTPS even before the first request. Redirect any HTTP request to HTTPS.",badCode:`// \u274C Serving over plain HTTP
// Node.js HTTP server \u2014 all traffic in plaintext
const http = require('http');
http.createServer(app).listen(3000);

// In the clear on the network:
// POST /api/login HTTP/1.1
// Content-Type: application/json
//
// {"email":"user@ex.com","password":"hunter2"}
//
// Anyone with tcpdump/Wireshark on the path sees this`,goodCode:`// \u2705 HTTPS + HSTS + HTTP redirect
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

// HSTS header \u2014 browsers always use HTTPS for 1 year
app.use((req, res, next) => {
  res.setHeader(
    'Strict-Transport-Security',
    'max-age=31536000; includeSubDomains; preload'
  );
  next();
});`}]}toggle(e){this.showGood[e]=!this.showGood[e]}isGood(e){return!!this.showGood[e]}static{this.\u0275fac=function(t){return new(t||n)}}static{this.\u0275cmp=f({type:n,selectors:[["app-api-security"]],standalone:!0,features:[v],decls:17,vars:0,consts:[[1,"api-security-page"],[1,"page-header"],[1,"breadcrumbs"],[1,"practices-grid"],[1,"practice-card",3,"showing-good"],[1,"practice-card"],[1,"card-header"],[1,"card-title-row"],[1,"card-emoji"],[1,"card-title"],[1,"toggle-pill",3,"click"],[1,"card-desc"],[1,"code-label-row"],[1,"code-label"],[1,"switch-btn",3,"click"],[1,"code-block"],[3,"textContent"]],template:function(t,d){t&1&&(o(0,"div",0)(1,"div",1)(2,"div",2),r(3,"Web Security \u203A API Security Best Practices"),i(),o(4,"h1"),r(5,"\u{1F511} API Security Best Practices"),i(),o(6,"p"),r(7,"Six essential security practices for production APIs. Each card starts with the "),o(8,"strong"),r(9,"bad pattern"),i(),r(10," \u2014 toggle to see the "),o(11,"strong"),r(12,"correct implementation"),i(),r(13,"."),i()(),o(14,"div",3),C(15,M,19,17,"div",4,k),i()()),t&2&&(a(15),S(d.practices))},dependencies:[T],styles:[".api-security-page[_ngcontent-%COMP%]{max-width:1040px;margin:0 auto;display:flex;flex-direction:column;gap:1.5rem}.page-header[_ngcontent-%COMP%]   .breadcrumbs[_ngcontent-%COMP%]{font-size:.8rem;color:#94a3b8;margin-bottom:.4rem}.page-header[_ngcontent-%COMP%]   h1[_ngcontent-%COMP%]{font-size:1.8rem;font-weight:800;margin:0 0 .5rem}.page-header[_ngcontent-%COMP%]   p[_ngcontent-%COMP%]{color:#475569;margin:0;line-height:1.6}.practices-grid[_ngcontent-%COMP%]{display:grid;grid-template-columns:1fr 1fr;gap:1.25rem}@media (max-width: 760px){.practices-grid[_ngcontent-%COMP%]{grid-template-columns:1fr}}.practice-card[_ngcontent-%COMP%]{background:#fff;border:2px solid #e2e8f0;border-radius:14px;overflow:hidden;display:flex;flex-direction:column;transition:border-color .2s}.practice-card.showing-good[_ngcontent-%COMP%]{border-color:#bbf7d0}.card-header[_ngcontent-%COMP%]{display:flex;align-items:center;justify-content:space-between;padding:1rem 1.1rem;gap:.75rem;border-bottom:1px solid #f1f5f9}.card-title-row[_ngcontent-%COMP%]{display:flex;align-items:center;gap:.6rem;flex:1}.card-title-row[_ngcontent-%COMP%]   .card-emoji[_ngcontent-%COMP%]{font-size:1.4rem;flex-shrink:0}.card-title-row[_ngcontent-%COMP%]   .card-title[_ngcontent-%COMP%]{margin:0;font-size:1rem;font-weight:700;color:#1e293b}.toggle-pill[_ngcontent-%COMP%]{padding:.35rem .85rem;border-radius:999px;font-size:.8rem;font-weight:700;cursor:pointer;border:2px solid transparent;transition:all .15s;white-space:nowrap;flex-shrink:0}.bad-pill[_ngcontent-%COMP%]{background:#fef2f2;border-color:#fecaca;color:#dc2626}.bad-pill[_ngcontent-%COMP%]:hover{background:#fee2e2}.good-pill[_ngcontent-%COMP%]{background:#f0fdf4;border-color:#bbf7d0;color:#16a34a}.good-pill[_ngcontent-%COMP%]:hover{background:#dcfce7}.card-desc[_ngcontent-%COMP%]{padding:.9rem 1.1rem;margin:0;font-size:.85rem;color:#475569;line-height:1.65;border-bottom:1px solid #f8fafc;min-height:70px}.code-label-row[_ngcontent-%COMP%]{display:flex;align-items:center;justify-content:space-between;padding:.5rem 1rem;background:#f8fafc;gap:.5rem;flex-wrap:wrap}.code-label[_ngcontent-%COMP%]{font-size:.75rem;font-weight:700}.bad-label[_ngcontent-%COMP%]{color:#dc2626}.good-label[_ngcontent-%COMP%]{color:#16a34a}.switch-btn[_ngcontent-%COMP%]{font-size:.73rem;font-weight:600;color:#d97706;background:none;border:none;cursor:pointer;padding:0;text-decoration:underline;white-space:nowrap}.switch-btn[_ngcontent-%COMP%]:hover{color:#f59e0b}.code-block[_ngcontent-%COMP%]{margin:0;padding:1rem;background:#0f172a;flex:1;overflow-x:auto}.code-block[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{font-family:Fira Code,monospace;font-size:.75rem;color:#e2e8f0;white-space:pre}.showing-good[_ngcontent-%COMP%]   .code-block[_ngcontent-%COMP%]   code[_ngcontent-%COMP%]{color:#86efac}"]})}}return n})();export{L as ApiSecurityComponent};
