/* eslint-disable */
/**
 * End-to-end smoke test for DataFlowHub, run INSIDE the dev container so the
 * gateway secret never leaves it:
 *
 *   docker compose exec -T dataflow-hub node - < dataflow-hub/scripts/smoke-e2e.js
 *
 * Signs requests the same way the gateway does (v2), then checks:
 * upload → worker processes → download → idempotent replay → key reuse 422 →
 * replayed request id 403 → tampered query 403 → pagination clamp → delete
 * (incl. deleting a job while it is still running) → 404 after delete.
 * Uses a throwaway user id, and deletes every job it creates.
 */
const crypto = require('crypto');

const BASE = process.env.SMOKE_BASE_URL || 'http://127.0.0.1:3100';
const SECRET = process.env.GATEWAY_HMAC_SECRET;
const USER = { id: `smoke-${Date.now()}`, email: 'smoke@example.test', role: 'member' };
if (!SECRET) { console.error('GATEWAY_HMAC_SECRET not set in this container'); process.exit(2); }

let failures = 0;
const created = [];
function check(name, ok, detail = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
}

function signedHeaders(method, pathWithQuery, contentLength = '', requestId = crypto.randomUUID()) {
  const timestamp = new Date().toISOString();
  const canonical = ['v2', timestamp, requestId, method.toUpperCase(), pathWithQuery,
    USER.id, USER.email, USER.role, contentLength].join('\n');
  const hmac = 'sha256=' + crypto.createHmac('sha256', SECRET).update(canonical).digest('hex');
  return {
    'x-user-id': USER.id, 'x-user-email': USER.email, 'x-user-role': USER.role,
    'x-request-id': requestId, 'x-gateway-timestamp': timestamp, 'x-gateway-hmac': hmac,
  };
}

async function call(method, path, { body, headers = {}, requestId } = {}) {
  const len = body ? String(body.length) : '';
  const res = await fetch(BASE + path, {
    method, body,
    headers: { ...signedHeaders(method, path, len, requestId), ...headers },
  });
  return res;
}

function multipart(fields, file) {
  const boundary = '----smoke' + crypto.randomBytes(8).toString('hex');
  const parts = [];
  for (const [k, v] of Object.entries(fields)) {
    parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`);
  }
  parts.push(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${file.name}"\r\nContent-Type: text/csv\r\n\r\n`);
  const body = Buffer.concat([Buffer.from(parts.join('')), Buffer.from(file.content), Buffer.from(`\r\n--${boundary}--\r\n`)]);
  return { body, contentType: `multipart/form-data; boundary=${boundary}` };
}

async function upload(csv, name, key, rules = { requiredFields: ['email'], emailFields: ['email'] }) {
  const { body, contentType } = multipart(
    { processingType: 'validation', validationRules: JSON.stringify(rules) },
    { name, content: csv },
  );
  const headers = { 'content-type': contentType };
  if (key) headers['idempotency-key'] = key;
  const res = await call('POST', '/jobs/upload', { body, headers });
  const json = await res.json().catch(() => ({}));
  const job = json.data?.job ?? json.data ?? json.job ?? json;
  if (job?.id && !created.includes(job.id)) created.push(job.id);
  return { res, json, job };
}

async function waitFor(id, predicate, timeoutMs = 30_000) {
  const start = Date.now();
  let job;
  while (Date.now() - start < timeoutMs) {
    const res = await call('GET', `/jobs/${id}`);
    const json = await res.json();
    job = json.data?.job ?? json.data ?? json.job ?? json;
    if (predicate(job)) return job;
    await new Promise(r => setTimeout(r, 300));
  }
  return job;
}

// Helper modes for manual failure drills (e.g. kill the worker mid-job):
//   ... node - upload-large [rows]   → prints the new job id
//   ... node - status <jobId>        → prints status / progress / retries
//   ... node - delete <jobId>
// The user id is fixed in these modes so the job can be looked up again.
const mode = process.argv[2];
if (mode) {
  USER.id = 'smoke-drill';
  (async () => {
    if (mode === 'upload-large') {
      const rows = Number(process.argv[3] || 400_000);
      let csv = 'name,email\n';
      for (let i = 0; i < rows; i++) csv += `user${i},user${i}@example.com\n`;
      const { res, job } = await upload(csv, 'drill.csv');
      console.log(res.status, job?.id);
    } else if (mode === 'status') {
      const res = await call('GET', `/jobs/${process.argv[3]}`);
      const json = await res.json();
      const j = json.data?.job ?? json.data ?? json.job ?? json;
      console.log(JSON.stringify({ status: j.status, progress: j.progress, retry_count: j.retry_count, total_rows: j.total_rows,
        events: (j.events || []).map(e => e.event_type) }));
    } else if (mode === 'delete') {
      console.log((await call('DELETE', `/jobs/${process.argv[3]}`)).status);
    }
  })().catch(err => { console.error(err); process.exit(1); });
} else (async () => {
  // 1. Upload + processing
  const csv = 'name,email\nAda,ada@example.com\nBob,not-an-email\nCy,cy@example.com\n';
  const key = 'smoke-' + crypto.randomUUID();
  const first = await upload(csv, 'people.csv', key);
  check('upload accepted (201/202)', [200, 201, 202].includes(first.res.status), `status ${first.res.status} ${JSON.stringify(first.json).slice(0, 200)}`);
  const id = first.job?.id;
  if (!id) { console.log(JSON.stringify(first.json)); process.exit(1); }

  const done = await waitFor(id, j => ['completed', 'failed'].includes(j?.status));
  check('worker completed the job', done?.status === 'completed', `status ${done?.status} ${done?.error_message ?? ''}`);
  check('row counts 3 total / 2 valid / 1 invalid',
    done?.total_rows === 3 && done?.valid_rows === 2 && done?.invalid_rows === 1,
    JSON.stringify({ t: done?.total_rows, v: done?.valid_rows, i: done?.invalid_rows }));
  check('internal file path not exposed', done && !('original_file_path' in done));
  const fileTypes = (done?.files ?? done?.processed_files ?? []).map(f => f.file_type).sort();
  check('one row per output file type', JSON.stringify(fileTypes) === JSON.stringify(['clean', 'invalid']), JSON.stringify(fileTypes));

  // 2. Download
  const dl = await call('GET', `/jobs/${id}/download/clean`);
  const text = await dl.text();
  check('download clean file', dl.status === 200 && text.includes('ada@example.com') && !text.includes('not-an-email'), `status ${dl.status}`);
  check('download has a filename', /people_valid\.csv/.test(dl.headers.get('content-disposition') || ''), dl.headers.get('content-disposition'));
  const dlMissing = await call('GET', `/jobs/${id}/download/nope`);
  check('unknown download type rejected (4xx)', dlMissing.status >= 400 && dlMissing.status < 500, `status ${dlMissing.status}`);

  // 3. Idempotency
  const replay = await upload(csv, 'people.csv', key);
  check('same key + same request replays the same job', replay.job?.id === id && replay.res.headers.get('idempotent-replayed') === 'true',
    `status ${replay.res.status} id ${replay.job?.id}`);
  const reuse = await upload(csv + 'Dee,dee@example.com\n', 'people.csv', key);
  check('same key + different file → 422', reuse.res.status === 422, `status ${reuse.res.status}`);

  // 4. Gateway guard
  const rid = crypto.randomUUID();
  const r1 = await call('GET', '/jobs?limit=5', { requestId: rid });
  const r2 = await call('GET', '/jobs?limit=5', { requestId: rid });
  check('replayed request id rejected (403)', r1.status === 200 && r2.status === 403, `${r1.status} then ${r2.status}`);
  const tampered = await fetch(BASE + '/jobs?limit=99', { headers: signedHeaders('GET', '/jobs?limit=5') });
  check('tampered query rejected (403)', tampered.status === 403, `status ${tampered.status}`);
  const noHeaders = await fetch(BASE + '/jobs');
  check('direct access without gateway headers rejected (403)', noHeaders.status === 403, `status ${noHeaders.status}`);

  // 5. Validation / clamping
  const big = await call('GET', '/jobs?limit=100000&offset=-5');
  check('huge limit / negative offset do not error', big.status === 200, `status ${big.status}`);
  const badType = multipart({ processingType: 'rm -rf' }, { name: 'x.csv', content: 'a\n1\n' });
  const badRes = await call('POST', '/jobs/upload', { body: badType.body, headers: { 'content-type': badType.contentType } });
  check('invalid processingType → 400', badRes.status === 400, `status ${badRes.status}`);
  // multipart() labels the part text/csv, so this proves the client-sent
  // MIME type alone is not trusted.
  const notCsv = await upload('MZ', 'x.exe');
  check('non-CSV upload → 415 (even when labelled text/csv)', notCsv.res.status === 415, `status ${notCsv.res.status}`);

  // 6. Malformed CSV is a final failure, not retried
  const bad = await upload('a,b\n1,2\n"unterminated,3\n', 'broken.csv');
  const badDone = await waitFor(bad.job.id, j => ['completed', 'failed'].includes(j?.status));
  check('malformed CSV fails without retries', badDone?.status === 'failed' && (badDone?.retry_count ?? 0) === 0,
    `status ${badDone?.status} retries ${badDone?.retry_count}`);

  // 6b. Real-world files: bad rows, other separators, names, ids
  const ragged = await upload('name,email\nAda,ada@example.com\nBob\nCy,cy@example.com,EXTRA\nDee,dee@example.com\n', 'ragged.csv');
  const raggedDone = await waitFor(ragged.job.id, j => ['completed', 'failed'].includes(j?.status));
  check('rows with missing/extra values become invalid rows, the file still completes',
    raggedDone?.status === 'completed' && raggedDone?.valid_rows === 2 && raggedDone?.invalid_rows === 2,
    `status ${raggedDone?.status} ${raggedDone?.valid_rows}/${raggedDone?.invalid_rows} ${raggedDone?.error_message ?? ''}`);
  const semi = await upload('name;email\nAda;ada@example.com\n', 'excel-export.csv');
  const semiDone = await waitFor(semi.job.id, j => ['completed', 'failed'].includes(j?.status));
  check('semicolon-separated file is split into columns', semiDone?.valid_rows === 1 && semiDone?.invalid_rows === 0,
    `${semiDone?.valid_rows}/${semiDone?.invalid_rows}`);
  const unicodeName = 'গ্রাহক-ডেটা.csv';
  const named = await upload('name,email\nAda,ada@example.com\n', unicodeName);
  const namedJob = await waitFor(named.job.id, j => !!j?.file_name);
  check('non-English file name kept', namedJob?.file_name === unicodeName, JSON.stringify(namedJob?.file_name));
  const listed = await (await call('GET', '/jobs?limit=20')).json();
  const listedRagged = (listed.data || []).find(j => j.id === ragged.job.id);
  check('job list includes row counts', listedRagged?.valid_rows === 2 && listedRagged?.invalid_rows === 2, JSON.stringify(listedRagged));
  const badId = await call('GET', '/jobs/not-a-job-id');
  check('unknown job id → 404, not 500', badId.status === 404, `status ${badId.status}`);
  const health = await (await fetch(BASE + '/health')).json();
  check('health reports the worker', health.checks?.worker?.ok === true, JSON.stringify(health.checks?.worker));

  // 7. Delete while running (large file so the worker is mid-flight)
  let large = 'name,email\n';
  for (let i = 0; i < 300_000; i++) large += `user${i},user${i}@example.com\n`;
  const uploadsBefore = new Set(require('fs').readdirSync('/app/uploads'));
  const running = await upload(large, 'large.csv');
  await waitFor(running.job.id, j => j?.status === 'processing' && (j?.progress ?? 0) > 0, 15_000);
  const del = await call('DELETE', `/jobs/${running.job.id}`);
  check('delete running job → 202 or 204', [202, 204].includes(del.status), `status ${del.status}`);
  const gone = await call('GET', `/jobs/${running.job.id}`);
  check('deleted job is hidden (404)', gone.status === 404, `status ${gone.status}`);
  // The worker must not leave files behind, whether it noticed the delete at
  // a progress tick or only while finalising. Give it time to finish/stop.
  await new Promise(r => setTimeout(r, 6000));
  const fs = require('fs');
  const leftovers = fs.readdirSync('/app/processed').filter(f => f.startsWith(running.job.id))
    .concat(fs.readdirSync('/app/uploads').filter(f => !uploadsBefore.has(f)));
  check('deleted running job leaves no result files', leftovers.length === 0, leftovers.join(', '));

  // Cleanup everything we created
  for (const jobId of created) await call('DELETE', `/jobs/${jobId}`).catch(() => {});
  const afterDelete = await call('GET', `/jobs/${id}`);
  check('first job deleted (404)', afterDelete.status === 404, `status ${afterDelete.status}`);

  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch(err => { console.error(err); process.exit(1); });
