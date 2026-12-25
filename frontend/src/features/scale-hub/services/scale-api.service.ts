import { Injectable } from '@angular/core';
import { HttpClient, HttpErrorResponse, HttpHeaders } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { environment } from '../../../environments/environment';

/** Every call goes through the gateway: /scale/* → (JWT checked, HMAC-signed) → HAProxy → scale-hub. */

export type PaymentStatus = 'PROCESSING' | 'SUCCEEDED' | 'FAILED' | 'UNKNOWN';
export const PSP_MODES = ['ok', 'decline', 'slow', 'timeout_after_charge', 'error_after_charge', 'error_before_charge', 'flaky'] as const;
export type PspMode = (typeof PSP_MODES)[number];

export interface Account {
  account_id: string;
  shard_id: number;
  node_id: number;
  owner: string;
  currency: string;
  balance_minor: string;
  created_at: string;
}

export interface Payment {
  payment_id: string;
  account_id: string;
  shard_id: number;
  amount_minor: string;
  currency: string;
  status: PaymentStatus;
  client_key: string;
  psp_key: string;
  psp_ref: string | null;
  failure_code: string | null;
  attempt: number;
  created_at: string;
  updated_at: string;
  events?: Array<{ from_status: PaymentStatus | null; to_status: PaymentStatus; reason: string; created_at: string }>;
}

export type Consistency = 'strong' | 'eventual' | 'ryw';
export type ProtectMode = 'none' | 'singleflight' | 'lock';
export type NetworkFault = 'partition' | 'blackhole' | 'latency' | 'heal';
export interface ShardMove {
  id: string; logical_shard: number; from_node: number; to_node: number;
  status: 'REQUESTED' | 'COPYING' | 'FROZEN' | 'SWITCHED' | 'DONE' | 'FAILED';
  detail: Record<string, unknown>; error: string | null; frozen_ms: number | null; requested_at: string; finished_at: string | null;
}
export interface ReplicaStatus {
  nodeId: number; configured: boolean;
  primary?: { primary_lsn?: string; stream?: { state: string; replay_lsn: string; lag_bytes: number; replay_lag_ms: number | null } | null; error?: string };
  replica?: { in_recovery?: boolean; replay_lsn?: string; apply_delay?: string; since_last_replay_ms?: number | null; error?: string };
}
export interface CacheView {
  configured: boolean; up?: boolean; keys?: number; error?: string;
  settings: { enabled: boolean; ttlS: number; protect: ProtectMode; loadCostMs: number };
  memory?: { used?: string; max?: string; policy?: string };
  stats?: { hits: number; misses: number; db_loads: number; lock_waits: number; invalidations: number; errors: number; hit_ratio: number | null };
}
export interface NetworkLink { name: string; upstream: string; state: 'healthy' | NetworkFault; toxics: Record<string, unknown>[] }
export interface StoredFile {
  file_id: string; name: string; content_type: string; size_bytes: number; part_size: number; parts_total: number;
  status: 'UPLOADING' | 'READY'; created_at: string; completed_at: string | null;
}
export interface UploadPlan extends StoredFile {
  uploaded: { part: number; size: number }[];
  missing: { part: number; start: number; end: number; url: string }[];
}

export interface LedgerEntry { txn_id: string; direction: 'D' | 'C'; amount_minor: string; created_at: string; partition: string }

export interface PaymentResult {
  payment: Payment;
  httpStatus: number;          // 201 final, 202 pending, 200 replay
  replayed: boolean;
  servedBy: string | null;     // which API replica answered (HAProxy header)
}

export interface Invariants {
  ok: boolean;
  violations: string[];
  nodes: Array<Record<string, number> & { nodeId: number }>;
  credited: { count: number; sum: number };
  psp: { succeeded_count: number; succeeded_sum: number; started_at: string; mode: string } | null;
  creditedSincePspStart: { count: number; sum: number } | null;
  pspMatchesCredited: boolean | null;
}

export interface ShardsView {
  version: number;
  map: Array<{ logicalShard: number; nodeId: number; state: string }>;
  nodes: Array<{ nodeId: number; logicalShards: Array<{ shard: number; accounts: number; payments: number }> }>;
}

export interface PipelineView {
  outbox: Array<{ nodeId: number; backlog: number; oldestUnpublishedSeconds: number | null }>;
  outboxBacklog: number;
  projection: Array<{ status: string; currency: string; transitions: number; amount_minor: number }>;
  consumers: Array<{ consumer: string; processed: number; duplicates: number; dead_lettered: number; updated_at: string }>;
  recentDeadLetters: Array<{ id: number; kafka_partition: number; kafka_offset: string; event_id: string | null; error: string; raw: string; created_at: string }>;
}

export interface LoadView {
  replica: string;
  at: string;
  api: { inflight: number; maxInflight: number; readLimit: number; rps: number; p50Ms: number | null; p95Ms: number | null; p99Ms: number | null;
         shedInWindow: number; errors5xxInWindow: number; totals: { requests: number; shed: number; errors5xx: number } };
  psp: { state: 'closed' | 'open' | 'half_open'; inflight: number; maxInflight: number; consecutiveFailures: number; failureThreshold: number;
         admitted: number; rejectedOpen: number; rejectedBusy: number; timesOpened: number; failures: number };
  lb: Array<{ server: string; status: string; currentConnections: number; queued: number; responses: number; responses5xx: number; retries: number; redispatches: number }> | null;
}

export interface Ready { status: string; shardMapVersion?: number; nodes?: number; servedBy: string | null; latencyMs: number }

@Injectable({ providedIn: 'root' })
export class ScaleApiService {
  private base = `${environment.apiBaseUrl}/scale`;

  constructor(private http: HttpClient) {}

  async ready(): Promise<Ready> {
    const t0 = performance.now();
    try {
      const res = await firstValueFrom(this.http.get<{ status: string; shardMapVersion: number; nodes: number }>(`${this.base}/health/ready`, { observe: 'response' }));
      return { ...res.body!, servedBy: res.headers.get('x-served-by'), latencyMs: Math.round(performance.now() - t0) };
    } catch (err) {
      return { status: describeError(err), servedBy: null, latencyMs: Math.round(performance.now() - t0) };
    }
  }

  myAccounts() {
    return firstValueFrom(this.http.get<Account[]>(`${this.base}/accounts`));
  }
  createAccount(currency: string) {
    return firstValueFrom(this.http.post<Account>(`${this.base}/accounts`, { currency }));
  }
  account(id: string) {
    return firstValueFrom(this.http.get<Account>(`${this.base}/accounts/${id}`));
  }
  ledger(id: string) {
    return firstValueFrom(this.http.get<LedgerEntry[]>(`${this.base}/accounts/${id}/ledger?limit=20`));
  }
  payments(id: string) {
    return firstValueFrom(this.http.get<Payment[]>(`${this.base}/accounts/${id}/payments?limit=20`));
  }
  payment(accountId: string, paymentId: string) {
    return firstValueFrom(this.http.get<Payment>(`${this.base}/accounts/${accountId}/payments/${paymentId}`));
  }

  /**
   * One user action = one Idempotency-Key. Re-sending with the same key (the
   * "retry" button) returns the original payment instead of charging again.
   */
  async pay(accountId: string, amountMinor: number, currency: string, idempotencyKey: string, crashAfterPsp = false): Promise<PaymentResult> {
    let headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    if (crashAfterPsp) headers = headers.set('X-Chaos', 'crash-after-psp');
    const res = await firstValueFrom(this.http.post<Payment>(
      `${this.base}/accounts/${accountId}/payments`, { amount_minor: amountMinor, currency }, { headers, observe: 'response' }));
    return {
      payment: res.body!,
      httpStatus: res.status,
      replayed: res.headers.get('idempotent-replayed') === 'true',
      servedBy: res.headers.get('x-served-by'),
    };
  }

  pspMode() {
    return firstValueFrom(this.http.get<{ mode: PspMode; modes: string[] }>(`${this.base}/admin/psp/mode`));
  }
  setPspMode(mode: PspMode) {
    return firstValueFrom(this.http.put<{ mode: PspMode }>(`${this.base}/admin/psp/mode`, { mode }));
  }
  invariants() {
    return firstValueFrom(this.http.get<Invariants>(`${this.base}/admin/invariants`));
  }
  shards() {
    return firstValueFrom(this.http.get<ShardsView>(`${this.base}/admin/shards`));
  }
  pipeline() {
    return firstValueFrom(this.http.get<PipelineView>(`${this.base}/admin/pipeline`));
  }
  load() {
    return firstValueFrom(this.http.get<LoadView>(`${this.base}/admin/load`));
  }
  unresolved(status: 'UNKNOWN' | 'PROCESSING') {
    return firstValueFrom(this.http.get<Payment[]>(`${this.base}/admin/payments?status=${status}&limit=20`));
  }

  // ── Labs: live shard move, read replica, cache, network faults, files ──
  moveShard(shard: number, toNode: number) {
    return firstValueFrom(this.http.post<ShardMove>(`${this.base}/admin/shards/${shard}/move`, { to_node: toNode }));
  }
  shardMoves() {
    return firstValueFrom(this.http.get<ShardMove[]>(`${this.base}/admin/shard-moves`));
  }
  replicas() {
    return firstValueFrom(this.http.get<ReplicaStatus[]>(`${this.base}/admin/replicas`));
  }
  setReplicaDelay(nodeId: number, delayMs: number) {
    return firstValueFrom(this.http.post<ReplicaStatus>(`${this.base}/admin/replicas/${nodeId}/delay`, { delay_ms: delayMs }));
  }
  /** A small top-up that returns the commit position (read-your-writes token). */
  async writeForLsn(accountId: string, amountMinor: number) {
    const res = await firstValueFrom(this.http.post<Payment>(`${this.base}/accounts/${accountId}/payments`,
      { amount_minor: amountMinor, currency: 'USD' },
      { headers: new HttpHeaders({ 'Idempotency-Key': newIdempotencyKey() }), observe: 'response' }));
    return { payment: res.body!, lsn: res.headers.get('X-Commit-LSN') ?? '' };
  }
  async readWithConsistency(accountId: string, consistency: Consistency, minLsn?: string) {
    const q = `consistency=${consistency}${minLsn ? '&min_lsn=' + encodeURIComponent(minLsn) : ''}`;
    const res = await firstValueFrom(this.http.get<Account>(`${this.base}/accounts/${accountId}?${q}`, { observe: 'response' }));
    return { account: res.body!, from: res.headers.get('X-Read-From') ?? '?', reason: res.headers.get('X-Read-Reason') ?? '' };
  }
  cache() {
    return firstValueFrom(this.http.get<CacheView>(`${this.base}/admin/cache`));
  }
  cacheSettings(patch: { enabled?: boolean; ttl_s?: number; protect?: ProtectMode; load_cost_ms?: number }) {
    return firstValueFrom(this.http.put<CacheView>(`${this.base}/admin/cache/settings`, patch));
  }
  cacheResetStats() {
    return firstValueFrom(this.http.post<CacheView>(`${this.base}/admin/cache/reset-stats`, {}));
  }
  cacheDrop(accountId: string) {
    return firstValueFrom(this.http.delete<void>(`${this.base}/admin/cache/accounts/${accountId}`));
  }
  async summary(accountId: string) {
    const res = await firstValueFrom(this.http.get<Record<string, unknown>>(`${this.base}/accounts/${accountId}/summary`, { observe: 'response' }));
    return { summary: res.body!, cache: res.headers.get('X-Cache') ?? '?' };
  }
  networkLinks() {
    return firstValueFrom(this.http.get<NetworkLink[]>(`${this.base}/admin/chaos/network`));
  }
  networkFault(link: string, fault: NetworkFault, latencyMs?: number) {
    return firstValueFrom(this.http.post<NetworkLink[]>(`${this.base}/admin/chaos/network/${link}`, { fault, latency_ms: latencyMs }));
  }
  files() {
    return firstValueFrom(this.http.get<StoredFile[]>(`${this.base}/files`));
  }
  startUpload(name: string, sizeBytes: number, contentType: string) {
    return firstValueFrom(this.http.post<StoredFile>(`${this.base}/files/uploads`, { name, size_bytes: sizeBytes, content_type: contentType || 'application/octet-stream' }));
  }
  uploadPlan(fileId: string) {
    return firstValueFrom(this.http.get<UploadPlan>(`${this.base}/files/uploads/${fileId}/parts`));
  }
  completeUpload(fileId: string) {
    return firstValueFrom(this.http.post<StoredFile>(`${this.base}/files/uploads/${fileId}/complete`, {}));
  }
  shareFile(fileId: string, ttlS: number) {
    return firstValueFrom(this.http.post<{ token: string; expires_at: string; cdn_url: string }>(`${this.base}/files/${fileId}/shares`, { ttl_s: ttlS }));
  }
  revokeShares(fileId: string) {
    return firstValueFrom(this.http.delete<{ revoked: number; note: string }>(`${this.base}/files/${fileId}/shares`));
  }
  deleteFile(fileId: string) {
    return firstValueFrom(this.http.delete<void>(`${this.base}/files/${fileId}`));
  }
  /**
   * PUT one part straight to the object store with its presigned URL. Plain
   * fetch, not HttpClient: the auth interceptor must not add a JWT here.
   */
  async putPart(url: string, body: Blob): Promise<void> {
    const res = await fetch(url, { method: 'PUT', body });
    if (!res.ok) throw new Error(`part upload failed: ${res.status}`);
  }
}

export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

export function money(minor: string | number, currency = 'USD'): string {
  return `${(Number(minor) / 100).toFixed(2)} ${currency}`;
}

/** Short, human error text (status + server code/message, plus request id if any). */
export function describeError(err: unknown): string {
  if (err instanceof HttpErrorResponse) {
    if (err.status === 0) return 'Network error — is the backend running?';
    const e = err.error?.error;
    const rid = err.headers?.get('x-request-id');
    const scaleDown = err.status === 502 || err.status === 503 ? ' (is the scale profile up? docker compose --profile scale up -d …)' : '';
    return `${err.status} ${e?.code ?? err.statusText}${e?.message ? ': ' + e.message : ''}${rid ? ` [request ${rid.slice(0, 8)}]` : ''}${scaleDown}`;
  }
  return (err as Error)?.message ?? String(err);
}
