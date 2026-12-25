// Calls the running service through its load balancer, signed like the gateway does.
//   node scripts/call.cjs GET "/orders?regionId=CTG"
// Needs no login, so it only works with the development secret on this machine.
const { createHmac, randomUUID } = require('node:crypto');

async function call(method, path, { email = process.env.CALL_AS ?? 'viewer@inventory.test', body, headers = {} } = {}) {
  const payload = body && JSON.stringify(body);
  const timestamp = new Date().toISOString(), requestId = randomUUID(), userId = 'script';
  const length = payload ? String(Buffer.byteLength(payload)) : '';
  const text = ['v2', timestamp, requestId, method, path, userId, email, '', length].join('\n');
  const secret = process.env.INVENTORY_HMAC_SECRET ?? 'dev-inventory-hmac-secret';
  const started = performance.now();
  const res = await fetch(`${process.env.INVENTORY_URL ?? 'http://127.0.0.1:3400'}${path}`, {
    method, body: payload,
    headers: {
      ...(payload && { 'content-type': 'application/json' }), ...headers,
      'x-gateway-timestamp': timestamp, 'x-request-id': requestId, 'x-user-id': userId, 'x-user-email': email,
      'x-gateway-hmac': `sha256=${createHmac('sha256', secret).update(text).digest('hex')}`,
    },
  });
  const answer = await res.text();
  return { status: res.status, ms: Math.round(performance.now() - started), servedBy: res.headers.get('x-served-by'), body: answer && JSON.parse(answer) };
}
module.exports = { call };

if (require.main === module) {
  const [method = 'GET', path = '/me', body] = process.argv.slice(2);
  call(method, path, { body: body && JSON.parse(body) }).then(r => console.log(JSON.stringify(r, null, 2)), e => { console.error(String(e)); process.exit(1); });
}
