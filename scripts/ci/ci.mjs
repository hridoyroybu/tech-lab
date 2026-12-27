#!/usr/bin/env node
// Runs the test jobs from jobs.mjs, on your machine and on GitHub Actions.
//
//   node scripts/ci/ci.mjs                      everything except end-to-end and AWS
//   node scripts/ci/ci.mjs --only=unit          one kind: unit, integration, ui, online, e2e, aws
//   node scripts/ci/ci.mjs backend              one or more jobs (names: see `list`)
//   node scripts/ci/ci.mjs backend --only=unit  both together
//   node scripts/ci/ci.mjs list                 show the jobs
//   node scripts/ci/ci.mjs --install            also run `npm ci` (GitHub always does)
//
// Integration tests get a throwaway PostgreSQL and Redis (docker-compose.test.yml).
// It is started when needed and removed afterwards, unless it was already running.
// At the end a summary table is printed (on GitHub: on the page of the run).
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { JOBS } from './jobs.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const IN_CI = process.env.GITHUB_ACTIONS === 'true';

const args = process.argv.slice(2).filter(a => a !== 'run');
const flags = new Set(args.filter(a => a.startsWith('--')));
const wanted = args.filter(a => !a.startsWith('--'));

const only = [...flags].find(f => f.startsWith('--only='))?.slice('--only='.length);
const KINDS = new Set(JOBS.flatMap(j => j.steps.map(s => s.kind)).filter(Boolean));

if (wanted[0] === 'list') {
  for (const j of JOBS) console.log(`  ${j.id.padEnd(16)} ${j.title}${j.localOnly ? '  (only on your machine)' : ''}`);
  console.log(`\n  --only=<kind>    ${[...KINDS].join(', ')}`);
  process.exit(0);
}
if (only !== undefined && !KINDS.has(only)) {
  console.error(`Unknown kind "${only}". Use one of: ${[...KINDS].join(', ')}`);
  process.exit(2);
}

const unknown = wanted.filter(id => !JOBS.some(j => j.id === id));
if (unknown.length) {
  console.error(`Unknown job(s): ${unknown.join(', ')}. Run: node scripts/ci/ci.mjs list`);
  process.exit(2);
}

const hasKind = (job) => job.steps.some(s => s.kind === only);
const selected = JOBS.filter(j => {
  if (wanted.length && !wanted.includes(j.id)) return false;
  if (only) return hasKind(j);
  return wanted.length > 0 || !j.localOnly;
});
if (!selected.length) {
  console.error(`Nothing to run: ${wanted.join(', ')} has no ${only} tests.`);
  process.exit(2);
}
if (IN_CI && selected.some(j => j.localOnly)) {
  console.error('End-to-end and AWS tests need your own login or keys, and run only on your machine.');
  process.exit(2);
}

/** Should this step run here, with these options? */
function wantsStep(step) {
  if (step.install) return IN_CI || flags.has('--install');
  if (step.ciOnly) return IN_CI;
  if (only) return step.kind === only || step.name === 'browser';
  return true;
}

// ── the throwaway databases ─────────────────────────────────

const compose = (...args) => spawnSync('docker', ['compose', '-f', 'docker-compose.test.yml', ...args], { cwd: ROOT, encoding: 'utf8' });
let stack = 'unknown'; // 'started' = by us, so we also remove it; 'theirs' = it was already running

function startStack() {
  if (stack !== 'unknown') return;
  const running = compose('ps', '--quiet', '--status', 'running');
  if (running.status !== 0) throw new Error('Integration tests need Docker. Start Docker Desktop and try again.');
  stack = running.stdout.trim().split('\n').filter(Boolean).length === 2 ? 'theirs' : 'started';
  const up = compose('up', '-d', '--wait');
  if (up.status !== 0) throw new Error(`The test databases did not start.\n${up.stderr}`);
}

function stopStack() {
  if (stack === 'started') compose('down', '--volumes');
  stack = 'unknown';
}

// ── running steps ───────────────────────────────────────────

const ANSI = /\x1b\[[0-9;]*m/g;

/** Pulls passed / failed / skipped counts out of a test runner's output. */
function parseCounts(out) {
  const text = out.replace(ANSI, '');
  const last = (re) => { const all = [...text.matchAll(re)]; return all.length ? Number(all.at(-1)[1]) : 0; };
  if (/^# pass \d+/m.test(text)) { // Node's own test runner
    return { passed: last(/^# pass (\d+)/gm), failed: last(/^# fail (\d+)/gm), skipped: last(/^# skipped (\d+)/gm) };
  }
  const jest = [...text.matchAll(/^Tests:\s+(.*)$/gm)].at(-1)?.[1];
  if (jest) {
    const n = (w) => Number(new RegExp(`(\\d+) ${w}`).exec(jest)?.[1] ?? 0);
    return { passed: n('passed'), failed: n('failed'), skipped: n('skipped') + n('todo') };
  }
  return { // Playwright
    passed: last(/^\s*(\d+) passed/gm),
    failed: last(/^\s*(\d+) failed/gm),
    skipped: last(/^\s*(\d+) skipped/gm) + last(/^\s*(\d+) did not run/gm),
  };
}

function runStep(step) {
  const command = !IN_CI && step.localRun ? step.localRun : step.run;
  return new Promise(resolve => {
    const t0 = Date.now();
    const child = spawn(command, {
      cwd: path.join(ROOT, step.cwd), shell: true,
      env: { ...process.env, FORCE_COLOR: '1' },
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
  let ok = true;
  try {
    for (const step of job.steps) {
      if (!wantsStep(step)) continue;
      if (step.stack) startStack();
      console.log(`▶ ${step.name}  (${step.cwd})`);
      const r = await runStep(step);
      const counts = step.kind ? parseCounts(r.out) : null;
      const failed = r.code !== 0;
      if (step.kind || failed) {
        rows.push({ job: job.id, step: step.name, kind: step.kind ?? '-', ...(counts ?? { passed: 0, failed: 0, skipped: 0 }),
          seconds: r.seconds, ok: !failed });
      }
      if (failed) { ok = false; break; }
    }
  } catch (err) {
    ok = false;
    console.error(`\n✗ ${err.message}`);
    rows.push({ job: job.id, step: 'setup', kind: '-', passed: 0, failed: 0, skipped: 0, seconds: 0, ok: false, note: err.message.split('\n')[0] });
  } finally {
    if (IN_CI) console.log('::endgroup::');
  }
  return ok;
}

function summary(results) {
  const lines = [
    '## Test summary',
    '',
    '| Job | Step | Kind | ✅ Passed | ❌ Failed | ⏭ Skipped | Time | Result |',
    '|---|---|---|---:|---:|---:|---:|---|',
    ...rows.map(r => `| ${r.job} | ${r.step} | ${r.kind} | ${r.passed} | ${r.failed} | ${r.skipped} | ${r.seconds.toFixed(1)} s | ${r.ok ? 'pass' : `**FAIL**${r.note ? ` — ${r.note}` : ''}`} |`),
    '',
    `**Jobs:** ${results.filter(r => r.ok).length} passed, ${results.filter(r => !r.ok).length} failed` +
      ` · **Tests:** ${rows.reduce((n, r) => n + r.passed, 0)} passed, ${rows.reduce((n, r) => n + r.failed, 0)} failed,` +
      ` ${rows.reduce((n, r) => n + r.skipped, 0)} skipped`,
  ];
  const md = lines.join('\n');
  console.log(`\n${md}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) fs.appendFileSync(process.env.GITHUB_STEP_SUMMARY, md + '\n');
}

const cleanup = () => { stopStack(); process.exit(130); };
process.on('SIGINT', cleanup);
process.on('SIGTERM', cleanup);

const results = [];
try {
  for (const job of selected) results.push({ id: job.id, ok: await runJob(job) });
} finally {
  stopStack();
}
summary(results);
process.exit(results.every(r => r.ok) ? 0 : 1);
