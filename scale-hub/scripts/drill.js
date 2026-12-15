/* eslint-disable */
/**
 * scale-hub end-to-end drill — run INSIDE the scale-hub container:
 *
 *   docker compose exec -T -e DRILL_API_URL=http://scale-lb:3200 scale-events node - < scale-hub/scripts/drill.js
 *   (from another container, so the drill survives the API crash step; scale-reconciler
 *   also works but skips the slice-2 event-pipeline checks)
 *
 * Proves, against real Postgres shards + mock PSP + reconciler:
 *  sharding spread · idempotent create · key reuse 422 · concurrent duplicate
 *  submits charge once · decline · PSP timeout after charging (UNKNOWN → reconciler
 *  → SUCCEEDED) · PSP error before charging (reconciler resends same key) · API
 *  crash right after the PSP charged (restart → reconciler) · WRONG_SHARD guard ·
 *  invariants (ledger balanced, balances = ledger, PSP charged == credited) ·
 *  slice 2: outbox drained via Redpanda · projection == ledger · duplicate
 *  delivery applied once · poison messages → DLQ without blocking the partition.
 */
const crypto = require('crypto');
const { Client } = require('pg');

// Run it from the scale-events container (it survives the API crash drill):
//   docker compose exec -T -e DRILL_API_URL=http://scale-lb:3200 scale-events node - < scale-hub/scripts/drill.js
const API = process.env.DRILL_API_URL || 'http://127.0.0.1:3200';
const PSP = process.env.PSP_URL || 'http://mock-psp:3300';
const LB_STATS = process.env.DRILL_LB_STATS || API.replace(/:3200$/, ':8404') + '/;csv';
let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${!ok && detail ? `  — ${detail}` : ''}`);
  if (!ok) failures++;
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const key = () => 'drill-' + crypto.randomUUID();

async function api(method, path, body, headers = {}) {
  const res = await fetch(API + path, {
    method, headers: { 'content-type': 'application/json', ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = text; }
  return { status: res.status, json, headers: res.headers };
}
const pay = (acct, amount, k, extra = {}) =>
  api('POST', `/accounts/${acct}/payments`, { amount_minor: amount, currency: 'USD' }, { 'idempotency-key': k, ...extra });
const setMode = mode => api('PUT', '/admin/psp/mode', { mode });
const balance = async acct => Number((await api('GET', `/accounts/${acct}`)).json.balance_minor);
const pspStats = async () => (await fetch(`${PSP}/admin/stats`)).json();

async function waitFor(fn, timeoutMs, label) {
  const start = Date.now();
  let last;
  while (Date.now() - start < timeoutMs) {
    try { last = await fn(); if (last && last.done) return last; } catch (e) { last = { error: e.message }; }
    await sleep(1000);
  }
  console.log(`  (timed out waiting for ${label}: ${JSON.stringify(last).slice(0, 200)})`);
  return last || {};
}
async function waitStatus(acct, paymentId, statuses, timeoutMs = 45_000) {
  return waitFor(async () => {
    const r = await api('GET', `/accounts/${acct}/payments/${paymentId}`);
    return { done: statuses.includes(r.json.status), payment: r.json };
  }, timeoutMs, `payment ${paymentId} → ${statuses}`);
}

(async () => {
  const ready = await api('GET', '/health/ready');
  check('api ready (catalog + both shards + shard map)', ready.status === 200, JSON.stringify(ready.json));
  await setMode('ok');

  // 1. Sharding spread
  const accounts = [];
  for (let i = 0; i < 40; i++) accounts.push((await api('POST', '/accounts', { owner: `drill-user-${i}`, currency: 'USD' })).json);
  const perNode = accounts.reduce((m, a) => (m[a.node_id] = (m[a.node_id] || 0) + 1, m), {});
  check('40 accounts spread over both shard nodes', Object.keys(perNode).length === 2, JSON.stringify(perNode));
  const A = accounts[0].account_id;

  // 2. Happy path + idempotency
  const k1 = key();
  const p1 = await pay(A, 1000, k1);
  check('payment succeeds (201 SUCCEEDED)', p1.status === 201 && p1.json.status === 'SUCCEEDED', `${p1.status} ${p1.json.status}`);
  check('balance credited 1000', (await balance(A)) === 1000);
  const replay = await pay(A, 1000, k1);
  check('same key replays (200, same payment, header set)',
    replay.status === 200 && replay.json.payment_id === p1.json.payment_id && replay.headers.get('idempotent-replayed') === 'true');
  const reuse = await pay(A, 2000, k1);
  check('same key + different amount → 422', reuse.status === 422, `${reuse.status}`);
  check('balance still 1000 after replays', (await balance(A)) === 1000);

  // 3. Double-click storm: 10 concurrent identical requests
  const before = await pspStats();
  const k2 = key();
  const storm = await Promise.all(Array.from({ length: 10 }, () => pay(A, 500, k2)));
  const ids = new Set(storm.map(r => r.json.payment_id));
  await waitStatus(A, [...ids][0], ['SUCCEEDED']);
  const after = await pspStats();
  check('10 concurrent submits → 1 payment', ids.size === 1, `${ids.size} ids`);
  check('…and the PSP charged exactly once', after.succeeded_count - before.succeeded_count === 1,
    `${after.succeeded_count - before.succeeded_count} charges`);
  check('balance 1500', (await balance(A)) === 1500);

  // 4. Decline
  await setMode('decline');
  const d = await pay(A, 300, key());
  check('declined card → FAILED, no credit', d.json.status === 'FAILED' && (await balance(A)) === 1500, d.json.status);

  // 5. PSP charged but the answer never arrived (timeout) — the core "cut off mid-flight" case
  await setMode('timeout_after_charge');
  const t = await pay(A, 700, key());
  check('PSP timeout → 202 UNKNOWN (not FAILED)', t.status === 202 && t.json.status === 'UNKNOWN', `${t.status} ${t.json.status}`);
  check('UNKNOWN payment not credited yet', (await balance(A)) === 1500);
  await setMode('ok');
  const tr = await waitStatus(A, t.json.payment_id, ['SUCCEEDED', 'FAILED']);
  check('reconciler finds the PSP charge → SUCCEEDED', tr.payment && tr.payment.status === 'SUCCEEDED', tr.payment && tr.payment.status);
  check('credited exactly once (2200)', (await balance(A)) === 2200);

  // 6. PSP failed before charging — reconciler resends with the SAME key
  await setMode('error_before_charge');
  const e = await pay(A, 400, key());
  check('PSP 503 → 202 UNKNOWN', e.status === 202 && e.json.status === 'UNKNOWN', `${e.status} ${e.json.status}`);
  await setMode('ok');
  const er = await waitStatus(A, e.json.payment_id, ['SUCCEEDED', 'FAILED']);
  check('reconciler resends (attempt 2) → SUCCEEDED', er.payment && er.payment.status === 'SUCCEEDED' && er.payment.attempt === 2,
    er.payment && `${er.payment.status} attempt ${er.payment.attempt}`);
  check('balance 2600', (await balance(A)) === 2600);

  // 7. An API replica dies right after the PSP charged, before recording it.
  //    Through HAProxy the client usually never notices: the LB re-sends the
  //    request to the other replica, and the same Idempotency-Key makes that a
  //    replay of the already-recorded payment (no second charge).
  const kc = key();
  const crash = await pay(A, 900, kc, { 'x-chaos': 'crash-after-psp' }).catch(err => ({ status: 'connection-dropped', error: err.message }));
  const survived = crash.status === 'connection-dropped' || crash.status === 502
    || (crash.status === 200 && crash.headers.get('idempotent-replayed') === 'true');
  check(`replica crashed mid-request → client got ${crash.status === 200 ? 'a replay from the other replica (LB retry)' : crash.status}`, survived, JSON.stringify(crash.json || crash).slice(0, 160));
  const lbStatus = async () => {
    const csv = await fetch(LB_STATS).then(r => r.text()).catch(() => '');
    return csv.split('\n').filter(l => l.startsWith('scale_api,api')).map(l => l.split(',')[17]);
  };
  const back = await waitFor(async () => { const st = await lbStatus(); return { done: st.length === 2 && st.every(x => x === 'UP'), st }; }, 90_000, 'replica back');
  check('crashed replica restarted by Docker and back in the LB (2/2 UP)', back.done === true, JSON.stringify(back.st));
  const replayAfterCrash = await pay(A, 900, kc);
  check('client retry after crash gets the SAME payment (no new charge)', replayAfterCrash.status === 200, `${replayAfterCrash.status} ${replayAfterCrash.json.status}`);
  const cr = await waitStatus(A, replayAfterCrash.json.payment_id, ['SUCCEEDED', 'FAILED']);
  check('reconciler completes the crashed payment → SUCCEEDED', cr.payment && cr.payment.status === 'SUCCEEDED', cr.payment && cr.payment.status);
  check('balance 3500 (credited once)', (await balance(A)) === 3500);

  // 8. WRONG_SHARD: a node refuses rows for logical shards it doesn't own
  const map = (await api('GET', '/admin/shards')).json.map;
  const foreign = map.find(m => m.nodeId === 0);
  const node1 = new Client({ connectionString: process.env.SHARD_NODE_URLS.split(',')[1] });
  await node1.connect();
  const wrong = await node1.query(
    `INSERT INTO accounts (account_id, shard_id, owner, currency) VALUES ($1, $2, 'intruder', 'USD')`,
    [crypto.randomUUID(), foreign.logicalShard]).then(() => 'inserted', err => err.code);
  await node1.end();
  check(`node 1 rejects a row for logical shard ${foreign.logicalShard} (owned by node 0) with SH001`, wrong === 'SH001', wrong);

  // 9. Invariants
  const unresolved = await waitFor(async () => {
    const r = await api('GET', '/admin/payments?status=UNKNOWN');
    const p = await api('GET', '/admin/payments?status=PROCESSING');
    return { done: r.json.length === 0 && p.json.length === 0, n: r.json.length + p.json.length };
  }, 45_000, 'no unresolved payments');
  check('scatter-gather: no UNKNOWN/PROCESSING payments left on any shard', unresolved.done === true);
  const inv = (await api('GET', '/admin/invariants')).json;
  check('invariants hold (ledger balanced, balances = ledger, no double post)', inv.ok === true, JSON.stringify(inv.violations));
  check('PSP charged == we credited', inv.pspMatchesCredited === true,
    JSON.stringify({ creditedSincePspStart: inv.creditedSincePspStart, psp: inv.psp && { n: inv.psp.succeeded_count, sum: inv.psp.succeeded_sum } }));

  // 10. Event pipeline (slice 2): outbox → relay → Redpanda → consumer → projection.
  //     Runs only where KAFKA_BROKERS is set (the scale-events container).
  if (process.env.KAFKA_BROKERS) {
    const { Kafka, Partitioners, logLevel } = require('kafkajs');
    const pipeline = async () => (await api('GET', '/admin/pipeline')).json;
    const counters = async () => (await pipeline()).consumers.find(c => c.consumer === 'payment-stats') || { processed: 0, duplicates: 0, dead_lettered: 0 };

    const drained = await waitFor(async () => { const p = await pipeline(); return { done: p.outboxBacklog === 0, backlog: p.outboxBacklog }; }, 30_000, 'outbox drained');
    check('relay drained every shard outbox to Redpanda', drained.done === true, JSON.stringify(drained));

    const matched = await waitFor(async () => {
      const [p, inv2] = [await pipeline(), (await api('GET', '/admin/invariants')).json];
      const succ = p.projection.filter(r => r.status === 'SUCCEEDED');
      const n = succ.reduce((s, r) => s + r.transitions, 0);
      const sum = succ.reduce((s, r) => s + r.amount_minor, 0);
      return { done: n === inv2.credited.count && sum === inv2.credited.sum, projected: { n, sum }, credited: inv2.credited };
    }, 30_000, 'projection matches ledger');
    check('projection SUCCEEDED (built from events) == ledger credited', matched.done === true, JSON.stringify(matched));

    // Synthetic test events use currency XTS (ISO "testing" code) and status
    // PROCESSING, so they never touch the SUCCEEDED totals checked above.
    const kafka = new Kafka({ clientId: 'drill', brokers: process.env.KAFKA_BROKERS.split(','), logLevel: logLevel.NOTHING });
    const producer = kafka.producer({ createPartitioner: Partitioners.DefaultPartitioner });
    await producer.connect();
    const synthetic = () => {
      const id = crypto.randomUUID();
      return { key: 'drill-synthetic', value: JSON.stringify({
        event_id: id, event_type: 'payment.processing', aggregate_type: 'payment', aggregate_id: id,
        occurred_at: new Date().toISOString(), source_node: -1,
        payload: { amount_minor: 1, currency: 'XTS', to_status: 'PROCESSING' } }) };
    };
    const topic = 'payments.events';

    const c0 = await counters();
    const dup = synthetic();
    await producer.send({ topic, messages: [dup, dup] });   // same event delivered twice
    const afterDup = await waitFor(async () => { const c = await counters(); return { done: c.processed >= c0.processed + 1 && c.duplicates >= c0.duplicates + 1, c }; }, 20_000, 'duplicate handled');
    check('same event delivered twice → applied once, 1 duplicate ignored (inbox)',
      afterDup.done && afterDup.c.processed === c0.processed + 1 && afterDup.c.duplicates === c0.duplicates + 1, JSON.stringify({ before: c0, after: afterDup.c }));

    const c1 = await counters();
    await producer.send({ topic, messages: [
      { key: 'drill-synthetic', value: 'this is not json' },
      { key: 'drill-synthetic', value: JSON.stringify({ event_id: crypto.randomUUID(), event_type: 'payment.succeeded', occurred_at: new Date().toISOString(), payload: { currency: 'XTS', amount_minor: -5, to_status: 'SUCCEEDED' } }) },
      synthetic(),                                          // a good event behind the two bad ones
    ] });
    const afterPoison = await waitFor(async () => { const c = await counters(); return { done: c.dead_lettered >= c1.dead_lettered + 2 && c.processed >= c1.processed + 1, c }; }, 20_000, 'poison handled');
    check('2 poison messages → dead-lettered (DLQ topic + table), not retried forever', afterPoison.done && afterPoison.c.dead_lettered === c1.dead_lettered + 2, JSON.stringify({ before: c1, after: afterPoison.c }));
    check('good event behind the poison ones is still processed (partition not blocked)', afterPoison.done && afterPoison.c.processed === c1.processed + 1);
    await producer.disconnect();
  } else {
    console.log('SKIP  event pipeline checks (run the drill from the scale-events container to include them)');
  }

  // 11. Gateway signature + ownership + load balancing (slice 3)
  if (process.env.GATEWAY_HMAC_SECRET) {
    const secret = process.env.GATEWAY_HMAC_SECRET;
    // Same canonical string as backend/src/lib/gateway-signature.ts (v2).
    const signed = (method, path, user, body, over = {}) => {
      const ts = new Date().toISOString();
      const rid = over.requestId || crypto.randomUUID();
      const text = body === undefined ? undefined : JSON.stringify(body);
      const len = text === undefined ? '' : String(Buffer.byteLength(text));
      const canon = ['v2', ts, rid, method, path, user, '', 'member', len].join('\n');
      const hmac = 'sha256=' + crypto.createHmac('sha256', over.secret || secret).update(canon).digest('hex');
      return fetch(API + path, { method, body: text, headers: {
        ...(text ? { 'content-type': 'application/json' } : {}),
        'x-gateway-timestamp': ts, 'x-request-id': rid, 'x-gateway-hmac': hmac,
        'x-user-id': user, 'x-user-email': '', 'x-user-role': 'member' } })
        .then(async r => ({ status: r.status, json: await r.json().catch(() => null) }));
    };
    const alice = 'drill-alice-' + crypto.randomUUID().slice(0, 8);
    const created = await signed('POST', '/accounts', alice, { owner: 'someone-else', currency: 'USD' });
    check('signed request: account owner comes from the gateway identity, not the body', created.status === 201 && created.json.owner === alice, JSON.stringify(created).slice(0, 160));
    const mine = await signed('GET', '/accounts', alice);
    check('GET /accounts (scatter-gather by owner) lists only my account', mine.status === 200 && mine.json.length === 1 && mine.json[0].account_id === created.json.account_id);
    const other = await signed('GET', `/accounts/${created.json.account_id}`, 'drill-mallory');
    check("another user can't read it (404)", other.status === 404, String(other.status));
    const rid = crypto.randomUUID();
    const first = await signed('GET', '/accounts', alice, undefined, { requestId: rid });
    const replay = await signed('GET', '/accounts', alice, undefined, { requestId: rid });
    check('replayed gateway request id → 403', first.status === 200 && replay.status === 403, `${first.status} ${replay.status}`);
    const forged = await signed('GET', '/accounts', alice, undefined, { secret: 'wrong-secret' });
    check('wrong signature → 403', forged.status === 403, String(forged.status));
    const servedBy = new Set();
    for (let i = 0; i < 20; i++) servedBy.add((await fetch(API + '/health/ready')).headers.get('x-served-by'));
    check('load balancer spreads requests over both replicas', servedBy.has('api1') && servedBy.has('api2'), [...servedBy].join(','));
  } else {
    console.log('SKIP  gateway checks (GATEWAY_HMAC_SECRET not set in this container)');
  }

  // 12. Live shard move (resharding lab): payments keep flowing while the
  //     account's logical shard moves to the other node, then moves back.
  {
    const acct = (await api('POST', '/accounts', { owner: 'drill-move-' + crypto.randomUUID().slice(0, 8), currency: 'USD' })).json;
    const shard = acct.shard_id;
    const home = acct.node_id;
    const other = 1 - home;
    let paying = true, ok = 0, retried503 = 0;
    const payer = async () => {
      while (paying) {
        const k = key();
        for (;;) {                                  // same key until a final answer
          const r = await pay(acct.account_id, 100, k).catch(() => ({ status: 0 }));
          if (r.status === 503 || r.status === 0) { retried503++; await sleep(200); continue; }
          if (r.status === 201 || r.status === 202 || r.status === 200) ok++;
          break;
        }
        await sleep(30);
      }
    };
    const payers = [payer(), payer(), payer()];
    const moveAndWait = async to => {
      const req = await api('POST', `/admin/shards/${shard}/move`, { to_node: to });
      if (req.status !== 202) return { status: 'not-started', detail: req.json };
      const res = await waitFor(async () => {
        const m = (await api('GET', '/admin/shard-moves')).json.find(x => String(x.id) === String(req.json.id));
        return { done: m && (m.status === 'DONE' || m.status === 'FAILED'), m };
      }, 90_000, 'shard move');
      return res.m || { status: 'timeout' };
    };
    await sleep(1500);
    const there = await moveAndWait(other);
    await sleep(1500);
    paying = false;
    await Promise.all(payers);
    check(`shard ${shard} moved node ${home} → ${other} under load (frozen ${there.frozen_ms} ms)`, there.status === 'DONE', JSON.stringify(there).slice(0, 300));
    const moved = (await api('GET', `/accounts/${acct.account_id}`)).json;
    check('account now served from the new node', moved.node_id === other, JSON.stringify(moved).slice(0, 120));
    // A payment whose PSP call finished during the freeze is credited a few
    // seconds later by the reconciler — wait for every one of them.
    const settled = await waitFor(async () => {
      const b = await balance(acct.account_id);
      return { done: b === ok * 100, b };
    }, 60_000, 'all payments credited');
    const bal = settled.b;
    check(`${ok} payments during the move (${retried503} retries on 503) → every one credited exactly once`,
      settled.done === true, JSON.stringify({ ok, expected: ok * 100, bal }));
    const src = new Client({ connectionString: process.env.SHARD_NODE_URLS.split(',')[home] });
    await src.connect();
    const left = Number((await src.query('SELECT count(*) AS n FROM accounts WHERE shard_id = $1', [shard])).rows[0].n);
    await src.end();
    check('old copy deleted from the source node', left === 0, `${left} rows left`);
    const back = await moveAndWait(home);
    check(`shard ${shard} moved back to node ${home}`, back.status === 'DONE', JSON.stringify(back).slice(0, 200));
    check('balance unchanged after moving back', (await balance(acct.account_id)) === bal);
    const inv3 = (await api('GET', '/admin/invariants')).json;
    check('invariants hold after both moves (PSP charged == credited)', inv3.ok === true && inv3.pspMatchesCredited === true,
      JSON.stringify({ ok: inv3.ok, v: inv3.violations, match: inv3.pspMatchesCredited }));
  }

  // 13. Read replica + read-your-writes (only when node 0 has a replica).
  {
    const status = (await api('GET', '/admin/replicas')).json;
    if (Array.isArray(status) && status[0]?.configured) {
      check('replica of node 0 is streaming', status[0].primary?.stream?.state === 'streaming', JSON.stringify(status[0]).slice(0, 200));
      let acct;
      for (let i = 0; i < 20 && !acct; i++) {
        const r = await api('POST', '/accounts', { owner: 'drill-ryw-' + crypto.randomUUID().slice(0, 8), currency: 'USD' });
        if (r.json.node_id === 0) acct = { ...r.json, __lsn: r.headers.get('x-commit-lsn') };
      }
      // Wait until the replica has replayed the new account (read-your-writes says so).
      await waitFor(async () => {
        const r = await api('GET', `/accounts/${acct.account_id}?consistency=ryw&min_lsn=${acct.__lsn}`);
        return { done: r.headers.get('x-read-from') === 'replica' };
      }, 20_000, 'replica caught up');
      await api('POST', '/admin/replicas/0/delay', { delay_ms: 3000 });
      await sleep(300);
      const w = await pay(acct.account_id, 700, key());
      const lsn = w.headers.get('x-commit-lsn');
      check('a write returns X-Commit-LSN', /^[0-9A-F]+\/[0-9A-F]+$/i.test(lsn || ''), String(lsn));
      const read = async q => {
        const r = await api('GET', `/accounts/${acct.account_id}?${q}`);
        return { from: r.headers.get('x-read-from'), reason: r.headers.get('x-read-reason'), bal: Number(r.json.balance_minor) };
      };
      const strong = await read('consistency=strong');
      const eventual = await read('consistency=eventual');
      const ryw = await read(`consistency=ryw&min_lsn=${lsn}`);
      check('strong read → primary, sees the new balance', strong.from === 'primary' && strong.bal === 700, JSON.stringify(strong));
      check('eventual read on a lagging replica → stale balance (0)', eventual.from === 'replica' && eventual.bal === 0, JSON.stringify(eventual));
      check('read-your-writes while lagging → falls back to primary, sees 700', ryw.from === 'primary' && ryw.bal === 700, JSON.stringify(ryw));
      await sleep(3500);
      const ryw2 = await read(`consistency=ryw&min_lsn=${lsn}`);
      check('read-your-writes after catch-up → served by the replica, sees 700', ryw2.from === 'replica' && ryw2.bal === 700, JSON.stringify(ryw2));
      await api('POST', '/admin/replicas/0/delay', { delay_ms: 0 });
    } else {
      console.log('  (no replica configured — section 13 skipped)');
    }
  }

  // 14. Cache lab: cache-aside, invalidate-after-commit, stampede protection.
  {
    const cs = (await api('GET', '/admin/cache')).json;
    if (cs.configured && cs.up) {
      await api('PUT', '/admin/cache/settings', { enabled: true, ttl_s: 30, protect: 'lock', load_cost_ms: 150 });
      await sleep(1100);                                         // settings are cached 1 s per process
      const acct = (await api('POST', '/accounts', { owner: 'drill-cache-' + crypto.randomUUID().slice(0, 8), currency: 'USD' })).json;
      await pay(acct.account_id, 500, key());
      const get = async () => {
        const r = await api('GET', `/accounts/${acct.account_id}/summary`);
        return { cache: r.headers.get('x-cache'), bal: Number(r.json.balance_minor) };
      };
      const a = await get(), b = await get();
      check('first summary read is a MISS, second a HIT', a.cache !== 'HIT' && b.cache === 'HIT' && b.bal === 500, JSON.stringify({ a, b }));
      await pay(acct.account_id, 250, key());
      const c = await get();
      check('a payment invalidates the cached summary (no stale balance)', c.cache !== 'HIT' && c.bal === 750, JSON.stringify(c));

      const loadsFor = async protect => {
        await api('PUT', '/admin/cache/settings', { protect });
        await sleep(1100);
        await api('DELETE', `/admin/cache/accounts/${acct.account_id}`);
        await api('POST', '/admin/cache/reset-stats');
        await Promise.all(Array.from({ length: 60 }, () => get()));
        return (await api('GET', '/admin/cache')).json.stats.db_loads;
      };
      const none = await loadsFor('none');
      const single = await loadsFor('singleflight');
      const lock = await loadsFor('lock');
      check(`stampede, 60 concurrent misses: none=${none}, singleflight=${single}, lock=${lock} DB loads`,
        none >= 20 && single <= 2 && lock === 1, JSON.stringify({ none, single, lock }));
      const d = await get();
      check('cached summary still matches the balance', d.bal === await balance(acct.account_id), JSON.stringify(d));
    } else {
      console.log('  (cache not configured — section 14 skipped)');
    }
  }

  // 15. Network faults (toxiproxy): partition, blackhole, slow PSP — CAP in practice.
  {
    const links = await api('GET', '/admin/chaos/network');
    if (links.status === 200 && Array.isArray(links.json)) {
      const fault = (link, f, extra = {}) => api('POST', `/admin/chaos/network/${link}`, { fault: f, ...extra });
      const onNode = async n => {
        for (let i = 0; i < 30; i++) {
          const r = await api('POST', '/accounts', { owner: 'drill-net-' + crypto.randomUUID().slice(0, 8), currency: 'USD' });
          if (r.json.node_id === n) return { ...r.json, lsn: r.headers.get('x-commit-lsn') };
        }
      };
      const a0 = await onNode(0), a1 = await onNode(1);
      await pay(a0.account_id, 300, key());
      await waitFor(async () => ({ done: (await api('GET', `/accounts/${a0.account_id}?consistency=eventual`)).json.balance_minor == 300 }), 20_000, 'replica has the balance');
      try {
        // Partition node 0's primary from the API.
        await fault('shard0', 'partition');
        let t = Date.now();
        const w0 = await pay(a0.account_id, 100, key());
        const wMs = Date.now() - t;
        check(`partition node 0: write refused fast with 503 NODE_UNAVAILABLE (${wMs} ms)`, w0.status === 503 && w0.json.error?.code === 'NODE_UNAVAILABLE' && wMs < 4000, JSON.stringify(w0.json));
        const s0 = await api('GET', `/accounts/${a0.account_id}?consistency=strong`);
        check('partition node 0: strong read refused (503) — consistency over availability', s0.status === 503, String(s0.status));
        const e0 = await api('GET', `/accounts/${a0.account_id}?consistency=eventual`);
        check('partition node 0: eventual read still served by the replica', e0.status === 200 && e0.headers.get('x-read-from') === 'replica' && e0.json.balance_minor == 300, JSON.stringify({ s: e0.status, from: e0.headers.get('x-read-from') }));
        const w1 = await pay(a1.account_id, 100, key());
        check('partition node 0: accounts on node 1 keep working', w1.status === 201, String(w1.status));
        const ready = await api('GET', '/health/ready');
        check('readiness stays 200 (degraded: node 0) so the LB keeps both replicas', ready.status === 200 && ready.json.degradedNodes?.includes(0), JSON.stringify(ready.json));
        await fault('shard0', 'heal');
        const w0b = await waitFor(async () => { const r = await pay(a0.account_id, 100, key()); return { done: r.status === 201, r }; }, 15_000, 'node 0 writes after heal');
        check('heal: node 0 writes work again', w0b.done === true);

        // Blackhole: the connection stays open but nothing comes back.
        await fault('shard1', 'blackhole');
        t = Date.now();
        const b1 = await pay(a1.account_id, 100, key());
        const bMs = Date.now() - t;
        check(`blackhole node 1: request fails after the query timeout instead of hanging (${bMs} ms)`, b1.status === 503 && bMs < 12_000, JSON.stringify({ status: b1.status, bMs }));
        await fault('shard1', 'heal');
        await waitFor(async () => { const r = await pay(a1.account_id, 100, key()); return { done: r.status === 201 }; }, 20_000, 'node 1 writes after heal');
        check('heal: node 1 writes work again', true);

        // Slow PSP: 2.5 s > the 2 s PSP timeout → UNKNOWN, settled later by the reconciler.
        await fault('psp', 'latency', { latency_ms: 2500 });
        const slow = await pay(a1.account_id, 100, key());
        check('slow PSP link (2.5 s): payment answered 202 UNKNOWN, not FAILED', slow.status === 202 && slow.json.status === 'UNKNOWN', JSON.stringify(slow.json).slice(0, 120));
        await fault('psp', 'heal');
        const settled = await waitFor(async () => {
          const p = (await api('GET', `/accounts/${a1.account_id}/payments/${slow.json.payment_id}`)).json;
          return { done: p.status === 'SUCCEEDED' || p.status === 'FAILED', p };
        }, 60_000, 'reconciler settles');
        check(`after heal the reconciler settles it (${settled.p?.status})`, settled.done === true);
      } finally {
        for (const l of ['shard0', 'shard1', 'psp']) await fault(l, 'heal').catch(() => undefined);
      }
      const inv4 = await waitFor(async () => {
        const j = (await api('GET', '/admin/invariants')).json;
        return { done: j.ok === true && j.pspMatchesCredited === true, j };
      }, 30_000, 'invariants after faults');
      check('invariants hold after all network faults', inv4.done === true, JSON.stringify(inv4.j?.violations ?? inv4.j).slice(0, 200));
    } else {
      console.log('  (toxiproxy not configured — section 15 skipped)');
    }
  }

  // 16. Files lab: resumable multipart upload → object storage (S3 API), share link through the CDN.
  {
    const owner = 'drill-files-' + crypto.randomUUID().slice(0, 8);
    const probe = await api('GET', `/files?owner=${owner}`);
    const start = await api('POST', '/files/uploads', { owner, name: 'drill.bin', size_bytes: 12 * 1024 * 1024, content_type: 'application/octet-stream' });
    if (probe.status === 200 && start.status === 201) {
      const data = crypto.randomBytes(12 * 1024 * 1024);
      const sha = crypto.createHash('sha256').update(data).digest('hex');
      // Presigned URLs name the host the *browser* uses (127.0.0.1:9000). Inside
      // Docker we connect to the store directly but keep that Host header so the signature holds.
      const http = require('http');
      const putPart = (url, body) => new Promise((resolve, reject) => {
        const u = new URL(url);
        const store = new URL(process.env.FILES_S3_URL || 'http://objectstore:8333');
        const req = http.request({ host: store.hostname, port: store.port, method: 'PUT', path: u.pathname + u.search,
          headers: { Host: u.host, 'Content-Length': body.length } }, res => { res.resume(); res.on('end', () => resolve(res.statusCode)); });
        req.on('error', reject); req.end(body);
      });
      const fileId = start.json.file_id;
      let plan = (await api('GET', `/files/uploads/${fileId}/parts?owner=${owner}`)).json;
      check('upload split into 3 parts (5 + 5 + 2 MiB)', plan.parts_total === 3 && plan.missing.length === 3, JSON.stringify({ t: plan.parts_total, m: plan.missing?.length }));
      const first = plan.missing[0];
      const s1 = await putPart(first.url, data.subarray(first.start, first.end));
      const early = await api('POST', `/files/uploads/${fileId}/complete`, { owner });
      check('complete with parts missing → 409 PARTS_MISSING', early.status === 409 && early.json.error?.code === 'PARTS_MISSING', JSON.stringify(early.json).slice(0, 150));
      // "Browser closed, came back later": ask again — part 1 is already there.
      plan = (await api('GET', `/files/uploads/${fileId}/parts?owner=${owner}`)).json;
      check('resume: part 1 already stored, only parts 2 and 3 requested', s1 === 200 && plan.uploaded.length === 1 && plan.missing.map(m => m.part).join() === '2,3',
        JSON.stringify({ s1, up: plan.uploaded, miss: plan.missing.map(m => m.part) }));
      for (const m of plan.missing) await putPart(m.url, data.subarray(m.start, m.end));
      const done = await api('POST', `/files/uploads/${fileId}/complete`, { owner });
      check('complete → READY', done.status === 200 && done.json.status === 'READY', JSON.stringify(done.json).slice(0, 150));

      const share = (await api('POST', `/files/${fileId}/shares`, { owner, ttl_s: 6 })).json;
      const cdnPath = new URL(share.cdn_url).pathname;
      const viaCdn = async () => {
        const r = await fetch('http://scale-cdn' + cdnPath);
        const buf = Buffer.from(await r.arrayBuffer());
        return { status: r.status, cache: r.headers.get('x-cache-status'), sha: crypto.createHash('sha256').update(buf).digest('hex') };
      };
      const c1 = await viaCdn(), c2 = await viaCdn();
      check(`CDN: first download ${c1.cache}, second ${c2.cache}; bytes intact`, c1.status === 200 && c2.cache === 'HIT' && c1.sha === sha && c2.sha === sha, JSON.stringify({ c1: c1.cache, c2: c2.cache }));
      const bad = await fetch('http://scale-cdn/s/' + 'x'.repeat(32));
      check('unknown token → 404', bad.status === 404, String(bad.status));
      await sleep(7000);
      const c3 = await viaCdn();
      check('after the link expires the CDN stops serving it (410)', c3.status === 410, JSON.stringify(c3));
      await api('DELETE', `/files/${fileId}?owner=${owner}`);
    } else {
      console.log(`  (files lab not running — section 16 skipped: ${start.status} ${JSON.stringify(start.json).slice(0, 100)})`);
    }
  }

  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} FAILED`}`);
  process.exit(failures === 0 ? 0 : 1);
})().catch(err => { console.error(err); process.exit(1); });
