import { config } from '../config';
import { badRequest, HttpError } from '../lib/errors';

/**
 * Network-fault lab. Toxiproxy sits between scale-hub and its dependencies
 * (shard primaries, the PSP) and can break those links on demand:
 *
 *   partition  proxy disabled: connections refused / dropped at once
 *   blackhole  bytes stop flowing but the connection stays open (the nasty
 *              one: without timeouts every request would hang forever)
 *   latency    every byte delayed by N ms
 *   heal       back to normal
 *
 * The catalog and the replication stream don't go through it, so e.g.
 * partitioning shard0 leaves its read replica reachable — the CAP demo.
 */
export const FAULTS = ['partition', 'blackhole', 'latency', 'heal'] as const;
export type Fault = typeof FAULTS[number];

async function tp(path: string, init?: RequestInit): Promise<unknown> {
  if (!config.TOXIPROXY_URL) throw new HttpError(503, 'NO_TOXIPROXY', 'Toxiproxy is not configured (TOXIPROXY_URL)');
  const res = await fetch(config.TOXIPROXY_URL + path, {
    ...init,
    headers: { 'content-type': 'application/json', ...(init?.headers ?? {}) },
    signal: AbortSignal.timeout(2000),
  });
  if (!res.ok && res.status !== 404) throw new HttpError(502, 'TOXIPROXY_ERROR', `toxiproxy ${res.status}: ${await res.text()}`);
  return res.status === 204 ? null : res.json().catch(() => null);
}

interface Proxy { name: string; listen: string; upstream: string; enabled: boolean; toxics: { name: string; type: string; attributes: Record<string, number> }[] }

export async function listLinks() {
  const proxies = (await tp('/proxies')) as Record<string, Proxy>;
  return Object.values(proxies).sort((a, b) => a.name.localeCompare(b.name)).map(p => ({
    name: p.name,
    upstream: p.upstream,
    state: !p.enabled ? 'partition'
      : p.toxics.some(t => t.type === 'timeout') ? 'blackhole'
      : p.toxics.some(t => t.type === 'latency') ? 'latency' : 'healthy',
    toxics: p.toxics.map(t => ({ type: t.type, ...t.attributes })),
  }));
}

export async function applyFault(name: string, fault: Fault, latencyMs = 500): Promise<void> {
  if (!/^[a-z0-9]+$/.test(name)) throw badRequest('bad link name');
  if (!FAULTS.includes(fault)) throw badRequest(`fault must be one of ${FAULTS.join(', ')}`);
  const proxy = (await tp(`/proxies/${name}`)) as Proxy | null;
  if (!proxy?.name) throw new HttpError(404, 'NOT_FOUND', `No link named ${name}`);

  // Start from a clean link, then add the one fault asked for.
  for (const t of proxy.toxics) await tp(`/proxies/${name}/toxics/${t.name}`, { method: 'DELETE' });
  await tp(`/proxies/${name}`, { method: 'POST', body: JSON.stringify({ enabled: fault !== 'partition' }) });

  if (fault === 'blackhole') {
    await tp(`/proxies/${name}/toxics`, {
      method: 'POST',
      body: JSON.stringify({ name: 'blackhole', type: 'timeout', stream: 'downstream', attributes: { timeout: 0 } }),
    });
  } else if (fault === 'latency') {
    if (!Number.isInteger(latencyMs) || latencyMs < 1 || latencyMs > 10_000) throw badRequest('latency_ms must be 1..10000');
    await tp(`/proxies/${name}/toxics`, {
      method: 'POST',
      body: JSON.stringify({ name: 'latency', type: 'latency', stream: 'downstream', attributes: { latency: latencyMs, jitter: Math.round(latencyMs / 10) } }),
    });
  }
}
