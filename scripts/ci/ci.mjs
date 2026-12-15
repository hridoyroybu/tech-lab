#!/usr/bin/env node
// Runs the CI jobs from jobs.mjs — on GitHub Actions and on your machine.
//
//   node scripts/ci/ci.mjs                 all jobs CI runs (no E2E)
//   node scripts/ci/ci.mjs --e2e           … plus PostgreSQL Lab E2E with your login
//   node scripts/ci/ci.mjs pglab-backend   only some jobs (ids: see `list`)
//   node scripts/ci/ci.mjs list            show the jobs
//   node scripts/ci/ci.mjs --install       also run `npm ci` (CI always does)
//
// Locally, PostgreSQL and Redis come from throwaway Docker containers on
// ports 55432 / 56379 (removed afterwards), so your dev data is never touched.
// In GitHub Actions they come from the workflow's service containers.
// At the end a summary table is printed (and written to the GitHub job summary).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOBS } from './jobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const IN_CI = process.env.GITHUB_ACTIONS === 'true';

const args = process.argv.slice(2).filter(a => a !== 'run');
const flags = new Set(args.filter(a => a.startsWith('--')));
const wanted = args.filter(a => !a.startsWith('--'));

if (wanted[0] === 'list') {
  for (const j of JOBS) {
    const where = j.localOnly ? `local only, needs ${j.optIn}` : 'CI + local';
    console.log(`  ${j.id.padEnd(16)} ${j.title}  (${where})`);
  }
  process.exit(0);
}

const unknown = wanted.filter(id => !JOBS.some(j => j.id === id));
if (unknown.length) {
  console.error(`Unknown job(s): ${unknown.join(', ')}. Run: node scripts/ci/ci.mjs list`);
  process.exit(2);
}

const selected = JOBS.filter(j => {
  if (wanted.length) return wanted.includes(j.id);
  if (j.localOnly) return !IN_CI && j.optIn && flags.has(j.optIn);
  return true;
});
if (IN_CI && selected.some(j => j.localOnly)) {
  console.error('E2E needs a real login and runs only on your machine.');
  process.exit(2);
}

// ── services ────────────────────────────────────────────────

const LOCAL = {
  postgres: { name: 'techlab-ci-postgres', port: 55432 },
  redis: { name: 'techlab-ci-redis', port: 56379 },
};

function serviceEnv(services) {
  const env = {};
  if (services.includes('postgres')) {
    const port = IN_CI ? 5432 : LOCAL.postgres.port;
    env.PGLAB_TEST_DATABASE_URL = `postgresql://dataflow:dataflow_secret@127.0.0.1:${port}/techlab_test`;
  }
  if (services.includes('redis')) {
    env.TEST_REDIS_URL = `redis://127.0.0.1:${IN_CI ? 6379 : LOCAL.redis.port}`;
  }
  return env;
}

function docker(...a) {
  return spawnSync('docker', a, { encoding: 'utf8' });
}

const started = new Set();

async function startLocalService(kind) {
  if (IN_CI || started.has(kind)) return;
  const { name, port } = LOCAL[kind];
  docker('rm', '-f', name);
  const run = kind === 'postgres'
    ? docker('run', '-d', '--rm', '--name', name, '-p', `127.0.0.1:${port}:5432`,
        '-e', 'POSTGRES_USER=dataflow', '-e', 'POSTGRES_PASSWORD=dataflow_secret', '-e', 'POSTGRES_DB=postgres',
        'postgres:15-alpine')
    : docker('run', '-d', '--rm', '--name', name, '-p', `127.0.0.1:${port}:6379`, 'redis:7-alpine');
  if (run.status !== 0) throw new Error(`Could not start ${kind} in Docker (is Docker running?)\n${run.stderr}`);
  started.add(kind);
  const probe = kind === 'postgres'
    ? ['exec', name, 'pg_isready', '-U', 'dataflow', '-h', '127.0.0.1']
    : ['exec', name, 'redis-cli', 'ping'];
  for (let i = 0; i < 60; i++) {
    if (docker(...probe).status === 0) {
      console.log(`  ✓ throwaway ${kind} ready on 127.0.0.1:${port}`);
      return;
    }
    await new Promise(r => setTimeout(r, 1000));
  }
  throw new Error(`${kind} did not become ready in time`);
}

function stopLocalServices() {
  for (const kind of started) docker('rm', '-f', LOCAL[kind].name);
  started.clear();
}

function portInUse(port) {
  return new Promise(resolve => {
    const s = net.connect(port, '127.0.0.1');
    s.once('connect', () => { s.destroy(); resolve(true); });
    s.once('error', () => resolve(false));
  });
}

// ── running steps ───────────────────────────────────────────

const ANSI = /\x1b\[[0-9;]*m/g;

/** Pulls passed / failed / skipped counts out of a test runner's output. */
function parseCounts(kind, out) {
  const text = out.replace(ANSI, '');
  const last = (re) => { const all = [...text.matchAll(re)]; return all.length ? Number(all.at(-1)[1]) : 0; };
  if (kind === 'node') {
    return { passed: last(/^# pass (\d+)/gm), failed: last(/^# fail (\d+)/gm), skipped: last(/^# skipped (\d+)/gm) };
  }
  if (kind === 'jest') {
    const line = [...text.matchAll(/^Tests:\s+(.*)$/gm)].at(-1)?.[1] ?? '';
    const n = (w) => Number(new RegExp(`(\\d+) ${w}`).exec(line)?.[1] ?? 0);
    return { passed: n('passed'), failed: n('failed'), skipped: n('skipped') + n('todo') };
  }
  // playwright (list reporter)
  return {
    passed: last(/^\s*(\d+) passed/gm),
    failed: last(/^\s*(\d+) failed/gm) + last(/^\s*(\d+) flaky/gm),
    skipped: last(/^\s*(\d+) skipped/gm) + last(/^\s*(\d+) did not run/gm),
  };
}

function runStep(step, env) {
  const command = !IN_CI && step.localRun ? step.localRun : step.run;
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn(command, {
      cwd: path.join(ROOT, step.cwd), shell: true,
      env: { ...process.env, FORCE_COLOR: '1', ...env, ...(step.env ?? {}) },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let out = '';
    const tee = (stream) => (chunk) => { out += chunk; stream.write(chunk); };
    child.stdout.on('data', tee(process.stdout));
    child.stderr.on('data', tee(process.stderr));
    child.on('close', code => resolve({ code: code ?? 1, out, seconds: (Date.now() - t0) / 1000 }));
  });
}

const rows = [];

async function runJob(job) {
  const banner = `━━ ${job.id}: ${job.title}`;
  console.log(`\n${banner}\n`);
  if (IN_CI) console.log(`::group::${job.id}`);
  const env = serviceEnv(job.services ?? []);
  let ok = true;
  try {
    for (const kind of job.services ?? []) await startLocalService(kind);
    if (job.id === 'pglab-e2e' && await portInUse(3000)) {
      throw new Error('Port 3000 is in use (probably the dev Docker backend, which uses your dev data).\n' +
        '  E2E starts its own backend on the TEST database. Stop the other one first:\n' +
        '    docker compose stop backend        (start it again later with: docker compose start backend)');
    }
    for (const step of job.steps) {
      if (!IN_CI && step.ciOnly) continue;
      if (!IN_CI && step.install && !flags.has('--install')) continue;
      console.log(`▶ ${step.name}  (${step.cwd})`);
      const r = await runStep(step, env);
      const counts = step.tests ? parseCounts(step.tests, r.out) : null;
      const failed = r.code !== 0;
      if (step.tests || failed) {
        rows.push({ job: job.id, step: step.name, layer: step.layer ?? '-', ...(counts ?? { passed: 0, failed: 0, skipped: 0 }),
          seconds: r.seconds, ok: !failed });
      }
      if (failed) { ok = false; break; }
    }
  } catch (err) {
    ok = false;
    console.error(`\n✗ ${err.message}`);
    rows.push({ job: job.id, step: 'setup', layer: '-', passed: 0, failed: 0, skipped: 0, seconds: 0, ok: false, note: err.message.split('\n')[0] });
  } finally {
    if (IN_CI) console.log('::endgroup::');
  }
  return ok;
}

function summary(results) {
  const lines = [
    '## Test summary',
    '',
    '| Job | Step | Layer | ✅ Passed | ❌ Failed | ⏭ Skipped | Time | Result |',
    '|---|---|---|---:|---:|---:|---:|---|',
    ...rows.map(r => `| ${r.job} | ${r.step} | ${r.layer} | ${r.passed} | ${r.failed} | ${r.skipped} | ${r.seconds.toFixed(1)} s | ${r.ok ? 'pass' : `**FAIL**${r.note ? ` — ${r.note}` : ''}`} |`),
    '',
    `**Jobs:** ${results.filter(r => r.ok).length} passed, ${results.filter(r => !r.ok).length} failed` +
      ` · **Tests:** ${rows.reduce((n, r) => n + r.passed, 0)} passed, ${rows.reduce((n, r) => n + r.failed, 0)} failed,` +
      ` ${rows.reduce((n, r) => n + r.skipped, 0)} skipped`,
  ];
  if (!IN_CI && !selected.some(j => j.id === 'pglab-e2e')) {
    lines.push('', '_E2E (real login) not run. Add `--e2e` to include it._');
  }
  const md = lines.join('\n');
  console.log(`\n${md}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}

const cleanup = () => { stopLocalServices(); process.exit(130); };
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

const results = [];
try {
  for (const job of selected) results.push({ id: job.id, ok: await runJob(job) });
} finally {
  stopLocalServices();
}
summary(results);
process.exit(results.every(r => r.ok) ? 0 : 1);
