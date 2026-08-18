import { Upstream } from './upstream-servers';

// ── Round Robin ───────────────────────────────────────────────
let rrIndex = 0;
/** Even distribution across upstreams. Simple and fair, but ignores load and capacity. */
export function roundRobin(healthy: Upstream[]): Upstream | null {
  if (!healthy.length) return null;
  const u = healthy[rrIndex % healthy.length];
  rrIndex++;
  return u;
}

// ── Weighted Round Robin ───────────────────────────────────────
// Expand pool by weight: A(weight=3) appears 3 times, B 2 times, C 1 time
let wrrIndex = 0;
/** Round robin biased by per-upstream weight — beefier servers get more traffic. */
export function weightedRoundRobin(healthy: Upstream[]): Upstream | null {
  if (!healthy.length) return null;
  const pool: Upstream[] = healthy.flatMap(u => Array(u.weight).fill(u));
  const u = pool[wrrIndex % pool.length];
  wrrIndex++;
  return u;
}

// ── Least Connections ──────────────────────────────────────────
/** Picks the upstream currently handling the fewest in-flight requests — adapts to real load. */
export function leastConnections(healthy: Upstream[]): Upstream | null {
  if (!healthy.length) return null;
  return healthy.reduce((min, u) => u.activeConnections < min.activeConnections ? u : min);
}

// ── Random ─────────────────────────────────────────────────────
/** Uniform random pick — trivially stateless, converges to even distribution at scale. */
export function random(healthy: Upstream[]): Upstream | null {
  if (!healthy.length) return null;
  return healthy[Math.floor(Math.random() * healthy.length)];
}

// ── IP Hash (sticky sessions) ──────────────────────────────────
/** Deterministic per-client mapping — same IP always lands on the same upstream (sticky sessions). */
export function ipHash(healthy: Upstream[], clientIp: string): Upstream | null {
  if (!healthy.length) return null;
  const hash = clientIp.split('').reduce((acc, c) => acc + c.charCodeAt(0), 0);
  return healthy[hash % healthy.length];
}

// ── Reset indices (called on upstream toggle) ──────────────────
/** Reset RR / WRR cursors so toggling an upstream's health doesn't skip slots. */
export function resetAlgorithmIndices(): void {
  rrIndex = 0;
  wrrIndex = 0;
}
