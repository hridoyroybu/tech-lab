import { api } from '../support/app';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { after, before, beforeEach, describe, it } from 'node:test';
import { ipHash, leastConnections, resetAlgorithmIndices, roundRobin, weightedRoundRobin } from '../../src/lib/lb-algorithms';
import { getUpstreams, Upstream } from '../../src/lib/upstream-servers';
import { lbRouter } from '../../src/routes/lb.routes';

const servers = [
  { id: 'A', weight: 3, activeConnections: 4 },
  { id: 'B', weight: 2, activeConnections: 1 },
  { id: 'C', weight: 1, activeConnections: 2 },
] as Upstream[];
const pick = (times: number, choose: () => Upstream | null) => Array.from({ length: times }, () => choose()!.id).join('');

describe('load balancing algorithms', () => {
  beforeEach(() => resetAlgorithmIndices());

  it('round robin takes turns', () => {
    assert.equal(pick(6, () => roundRobin(servers)), 'ABCABC');
  });

  it('weighted round robin gives stronger servers more requests', () => {
    assert.equal(pick(6, () => weightedRoundRobin(servers)), 'AAABBC');
  });

  it('least connections picks the server with the least work', () => {
    assert.equal(leastConnections(servers)!.id, 'B');
  });

  it('IP hash always sends the same visitor to the same server', () => {
    const visitor = () => ipHash(servers, '10.0.0.7')!.id;
    assert.equal(new Set(Array.from({ length: 20 }, visitor)).size, 1);
    assert.notEqual(ipHash(servers, '10.0.0.8')!.id, visitor());
  });

  it('gives nothing when there is no server', () => {
    assert.equal(roundRobin([]), null);
    assert.equal(weightedRoundRobin([]), null);
    assert.equal(leastConnections([]), null);
    assert.equal(ipHash([], '10.0.0.7'), null);
  });
});

describe('load balancer', () => {
  const lb = api({ '/lb': lbRouter });
  const upstream = http.createServer((_req, res) => res.end('{"ok":true}'));
  const realPorts = getUpstreams().map(u => u.port);

  before(async () => {
    await new Promise<void>(r => upstream.listen(0, '127.0.0.1', r));
    for (const u of getUpstreams()) u.port = (upstream.address() as AddressInfo).port;
  });
  after(() => {
    getUpstreams().forEach((u, i) => { u.port = realPorts[i]!; });
    upstream.close();
  });
  beforeEach(() => {
    for (const u of getUpstreams()) u.healthy = true;
    resetAlgorithmIndices();
  });

  const chosen = async () => (await lb.get('/lb/request')).body.chosenServer;

  it('sends requests to all servers in turn', async () => {
    assert.deepEqual([await chosen(), await chosen(), await chosen()], ['A', 'B', 'C']);
  });

  it('skips a server that is switched off', async () => {
    await lb.post('/lb/upstreams/B/toggle');
    assert.deepEqual([await chosen(), await chosen(), await chosen()], ['A', 'C', 'A']);
  });

  it('answers 503 when every server is off', async () => {
    for (const id of ['A', 'B', 'C']) await lb.post(`/lb/upstreams/${id}/toggle`);
    assert.equal((await lb.get('/lb/request')).status, 503);
  });

  it('answers 502 when the chosen server does not answer', async () => {
    const [a] = getUpstreams();
    const port = a!.port;
    a!.port = 9; // nothing listens here
    try {
      assert.equal((await lb.get('/lb/request')).status, 502);
    } finally {
      a!.port = port;
    }
  });

  it('answers 404 for an unknown server', async () => {
    assert.equal((await lb.post('/lb/upstreams/Z/toggle')).status, 404);
  });
});
