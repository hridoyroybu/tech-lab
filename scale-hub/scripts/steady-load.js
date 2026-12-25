/* eslint-disable */
/**
 * Steady background traffic through the load balancer, for the rolling-
 * restart scenario (slice 3). Run inside the scale-events container:
 *
 *   docker compose exec -T scale-events node - 40 20 < scale-hub/scripts/steady-load.js
 *     args: seconds (default 40), requests per second (default 20)
 *
 * While it runs, restart the API replicas one at a time from the host:
 *   docker restart tech-lab-scale-hub-1   (wait until it is healthy again)
 *   docker restart tech-lab-scale-hub-2
 *
 * Expected: every request succeeds. HAProxy stops routing to a replica as soon
 * as its readiness turns 503 (it keeps serving for 3 s while draining), and
 * re-sends a request whose connection failed to the other replica.
 */
const crypto = require('crypto');
const API = process.env.DRILL_API_URL || 'http://scale-lb:3200';
const seconds = Number(process.argv[2] || 40);
const rps = Number(process.argv[3] || 20);

(async () => {
  const acct = await fetch(API + '/accounts', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ owner: 'steady-load', currency: 'USD' }),
  }).then(r => r.json());

  const totals = { ok: 0, failed: 0, byStatus: {}, byReplica: {} };
  const record = (status, servedBy) => {
    totals.byStatus[status] = (totals.byStatus[status] || 0) + 1;
    if (servedBy) totals.byReplica[servedBy] = (totals.byReplica[servedBy] || 0) + 1;
    if (typeof status === 'number' && status < 300) totals.ok++; else totals.failed++;
  };
  const one = async i => {
    const isWrite = i % 2 === 0;
    try {
      const r = isWrite
        ? await fetch(`${API}/accounts/${acct.account_id}/payments`, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'idempotency-key': 'steady-' + crypto.randomUUID() },
            body: JSON.stringify({ amount_minor: 1, currency: 'USD' }),
          })
        : await fetch(`${API}/accounts/${acct.account_id}`);
      await r.arrayBuffer();
      record(r.status, r.headers.get('x-served-by'));
    } catch (err) {
      record('network-error');
    }
  };

  const inflight = [];
  const started = Date.now();
  let i = 0;
  let lastLine = 0;
  while (Date.now() - started < seconds * 1000) {
    inflight.push(one(i++));
    const sec = Math.floor((Date.now() - started) / 1000);
    if (sec !== lastLine && sec % 5 === 0) {
      lastLine = sec;
      console.log(`t=${sec}s sent=${i} ok=${totals.ok} failed=${totals.failed} replicas=${JSON.stringify(totals.byReplica)}`);
    }
    await new Promise(r => setTimeout(r, 1000 / rps));
  }
  await Promise.all(inflight);
  console.log(JSON.stringify({ sent: i, ...totals }));
  console.log(totals.failed === 0 ? 'NO FAILED REQUESTS' : `${totals.failed} FAILED REQUESTS`);
  process.exit(totals.failed === 0 ? 0 : 1);
})().catch(err => { console.error(err); process.exit(1); });
