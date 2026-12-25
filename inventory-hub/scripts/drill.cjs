// Failure drill: turns parts of the running system off and checks that the rest
// still behaves. It only stops and starts inventory containers; no data is changed.
//   node scripts/drill.cjs
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const path = require('node:path');
const { call } = require('./call.cjs');

const ROOT = path.resolve(__dirname, '../..');
const docker = (...args) => execFileSync('docker', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const compose = (...args) => docker('compose', '--profile', 'inventory', ...args);
const stopped = new Set();
const stop = (...services) => { services.forEach(s => stopped.add(s)); compose('stop', ...services); };
const start = (...services) => { compose('start', ...services); services.forEach(s => stopped.delete(s)); };
const pause = ms => new Promise(r => setTimeout(r, ms));

async function until(what, check, seconds = 60) {
  for (let i = 0; i < seconds; i++) {
    if (await check().catch(() => false)) return;
    await pause(1000);
  }
  throw new Error(`Waited ${seconds} s, but not: ${what}`);
}
const get = async (url, expected = 200) => {
  const r = await call('GET', url);
  assert.equal(r.status, expected, `${url} → ${r.status} ${JSON.stringify(r.body).slice(0, 200)}`);
  return r;
};
const allUp = async () => {
  const { body } = await call('GET', '/monitoring');
  return body.cacheUp && body.catalog.up && body.shards.every(s => s.primary.up && s.replica?.up && s.replica.following);
};
async function step(text, run) {
  process.stdout.write(`- ${text} … `);
  await run();
  console.log('ok');
}

async function main() {
  await step('everything is up', () => until('all databases up', allUp));
  await get('/dashboard'); // so there is a last good answer to fall back on

  await step('shard 1 primary off: its orders still load, from the read copy', async () => {
    stop('inventory-shard-1');
    const { body } = await get('/orders?regionId=CTG');
    assert.deepEqual(body.unavailableShards, []);
    assert.ok(body.items.length, 'orders are listed');
    const { body: m } = await get('/monitoring');
    assert.equal(m.shards[1].primary.up, false);
  });

  await step('shard 1 completely off: the other shard still works, the page is told what is missing', async () => {
    stop('inventory-shard-1-copy');
    const all = (await get('/orders')).body;
    assert.deepEqual(all.unavailableShards, [1]);
    assert.ok(all.items.every(o => ['DHK', 'SYL'].includes(o.regionId)) && all.items.length);
    await pause(11_000); // let the normal dashboard cache run out
    assert.equal((await get('/dashboard')).body.stale, true);
  });

  await step('shard 1 back on: everything recovers without a restart', async () => {
    start('inventory-shard-1');
    await until('shard 1 is ready', async () => (await call('GET', '/monitoring')).body.shards[1].primary.up);
    start('inventory-shard-1-copy');
    await until('all databases up', allUp);
    assert.deepEqual((await get('/orders')).body.unavailableShards, []);
  });

  await step('one API copy off: the load balancer uses the other one', async () => {
    const [first] = compose('ps', '-q', 'inventory-hub').trim().split(/\s+/);
    docker('stop', first);
    try {
      await pause(4000);
      const servers = new Set();
      for (let i = 0; i < 20; i++) servers.add((await get('/me')).servedBy);
      assert.equal(servers.size, 1);
    } finally { docker('start', first); }
    await until('both copies answer', async () => new Set([(await call('GET', '/me')).servedBy, (await call('GET', '/me')).servedBy]).size === 2);
  });

  await step('cache off: slower, but everything works', async () => {
    stop('inventory-cache');
    await get('/dashboard');
    await get('/products');
    start('inventory-cache');
    await until('cache is back', allUp);
  });

  await step('all numbers still agree', async () => {
    const { body } = await get('/monitoring/checks');
    assert.ok(body.checks.every(c => c.ok), JSON.stringify(body.checks));
  });
}

main()
  .then(() => console.log('Drill passed.'))
  .catch(err => { console.error(`FAILED\n${err.message}`); process.exitCode = 1; })
  .finally(() => { if (stopped.size) start(...stopped); });
