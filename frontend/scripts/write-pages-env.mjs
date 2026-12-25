// Writes src/environments/environment.pages.ts for the GitHub Pages build
// (`ng build --configuration pages`). Your own environment.ts and
// environment.prod.ts are never touched.
//
// The real environment files are git-ignored, so the deploy workflow builds
// one from env.example.ts:
//   - production: true, hasBackend: false (online, browser-only)
//   - every 'YOUR_…' placeholder is replaced by a GitHub Actions variable
//     named after the key, e.g. cognitoClientId → COGNITO_CLIENT_ID,
//     firebaseConfig.apiKey → FIREBASE_API_KEY, VAPID_KEY.key → VAPID_KEY.
// Only public values belong here: this file ends up in the browser bundle.
//
// Usage: node scripts/write-pages-env.mjs
// Locally it is safe too: try the online mode with `npx ng serve --configuration pages`.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const dir = new URL('../src/environments/', import.meta.url);
const template = readFileSync(new URL('env.example.ts', dir), 'utf8');

const snake = key => key.replace(/([a-z0-9])([A-Z])/g, '$1_$2').toUpperCase();
const PREFIX = { environment: '', firebaseConfig: 'FIREBASE_', VAPID_KEY: 'VAPID_' };

let section = '';
const missing = [];
const out = template.split(/\r?\n/).map(line => {
  const head = line.match(/^export const (\w+)/);
  if (head) section = head[1];

  if (section === 'environment' && /^\s*production:/.test(line)) return line.replace(/false/, 'true');
  if (section === 'environment' && /^\s*hasBackend:/.test(line)) return line.replace(/true/, 'false');

  const m = line.match(/^(\s*)(\w+):\s*(['"])([^'"]*)\3(,?)(.*)$/);
  if (!m) return line;
  const [, indent, key, quote, value, comma] = m;
  const name = section === 'VAPID_KEY' ? 'VAPID_KEY' : (PREFIX[section] ?? '') + snake(key);
  const given = process.env[name];
  if (given !== undefined && given !== '') return `${indent}${key}: ${JSON.stringify(given)}${comma}`;
  if (value.startsWith('YOUR_')) missing.push(name);
  return line;
}).join('\n');

writeFileSync(new URL('environment.pages.ts', dir), out);
// A fresh checkout (CI) has no environment.ts; the build needs the file to
// exist before it swaps in environment.pages.ts. Never overwrite a real one.
if (!existsSync(new URL('environment.ts', dir))) writeFileSync(new URL('environment.ts', dir), template);
console.log('Wrote src/environments/environment.pages.ts (hasBackend: false).');
if (missing.length) console.log(`Not set (kept as placeholders): ${missing.join(', ')}`);

// On GitHub, stop rather than publish a site nobody can log in to.
const NEEDED = ['COGNITO_REGION', 'COGNITO_USER_POOL_ID', 'COGNITO_CLIENT_ID', 'COGNITO_AUTH_DOMAIN'];
const absent = NEEDED.filter(name => missing.includes(name));
if (process.env.GITHUB_ACTIONS === 'true' && absent.length) {
  console.error(`::error::Login needs these repository Variables: ${absent.join(', ')}. See docs/DEPLOY.md.`);
  process.exit(1);
}
