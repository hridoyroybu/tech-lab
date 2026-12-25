# Backend Scenarios (problem → solution → proof)

Each scenario is a page in the UI and a test in `scale-hub/test/scenarios`. Format: **Problem**, **Mechanism**, **Fault switches** (what the UI can inject), **What the user sees**, **Acceptance criteria** (automatable invariants).

---

## S1. Payment interrupted mid-flight (headline scenario)

**Problem:** a payment touches our DB, a broker and an external PSP. A crash, timeout or network cut at any step must never double-charge, lose money, or leave a payment stuck forever.

**Mechanism:**
1. `POST /scale/payments` with `Idempotency-Key`. Idempotency row inserted `IN_PROGRESS` (unique on scope+key). Same key + different body → 422. Same key while in progress → 409. Same key after completion → stored response replayed.
2. Same transaction: `payments` row `CREATED`, `holds` on account, outbox `PaymentCreated`.
3. Executor (worker consuming `payments.v1`) moves to `AUTHORIZING` (version check), calls PSP with `psp_idempotency_key` (generated once, stored on the row — retries reuse it, so the PSP never charges twice).
4. PSP result → `AUTHORIZED`/`FAILED` + outbox event; **timeout or connection reset → `UNKNOWN`**, never `FAILED` (we don't know whether money moved).
5. `reconciler` queries PSP status for `UNKNOWN` and for `AUTHORIZING` older than N seconds, and settles them. PSP webhooks are a second, independent path to the same transition (idempotent on PSP event id; out-of-order webhooks ignored by state-machine guards).
6. Capture → ledger posting (double entry) via `ledger.v1` consumer with inbox dedupe.

**Fault switches (crash points):**

| Id | Where it breaks | Expected recovery |
|---|---|---|
| F1 | Client retries 5× quickly (double click, mobile retry) | One payment; four replays of the stored response |
| F2 | API process killed after DB commit, before responding | Client retry with same key gets the committed result |
| F3 | Relay killed after publish, before marking `published_at` | Event published twice; consumer inbox dedupes |
| F4 | Worker killed after PSP charged, before DB update ("charged but we don't know") | Payment stays `AUTHORIZING` → reconciler asks PSP → `AUTHORIZED`; no second charge thanks to PSP idempotency key |
| F5 | PSP times out (toxiproxy latency > timeout) | `UNKNOWN` → reconciled; circuit breaker opens if rate high |
| F6 | PSP returns 500 then succeeds | Bounded retries with jitter, same PSP key |
| F7 | Network partition worker↔Redpanda | Outbox backlog grows (visible), drains after heal; no loss |
| F8 | Webhook arrives before the API response / arrives twice / out of order | State-machine guards make it a no-op where invalid |
| F9 | Ledger consumer crashes mid-batch | Offset not committed → reprocessed → inbox dedupe; ledger still balanced |

**What the user sees:** a state-machine diagram lighting up per transition, a timeline of events with which process did what, the trace link, account balance and hold, and an "invariants" panel.

**Acceptance criteria (checked automatically after every run):**
- For every PSP charge there is exactly one `payments` row in a terminal or reconcilable state; PSP total charged == our captured total.
- Σ debits == Σ credits per `txn_id` and globally.
- No payment remains non-terminal longer than reconciler interval + PSP timeout.
- No idempotency key maps to two payments.

---

## S2. One million requests

**Problem:** what happens when traffic is far above capacity, and how do we stay correct and recover?

**Mechanism:** the UI does **not** send 1M requests from the browser (a browser caps ~6 connections per host on HTTP/1.1 and a tab cannot generate that load). The UI submits a **run definition** → `loadgen` runs k6 (`constant-arrival-rate` / `ramping-arrival-rate` executors) against the edge, and streams live metrics back over SSE.

Modes to compare side by side:
- **A. Synchronous writes** — each request writes to its shard. Expected: latency climbs, PgBouncer queues, then shedding (503) and rate limiting (429) protect the DB; no 500s, no corruption.
- **B. Queue-based load levelling** — API validates, writes to `loadtest.ingest.v1`, returns `202 Accepted` + status URL. Batch writer consumes with bounded concurrency and multi-row `INSERT`/`COPY`. Expected: very high acceptance rate, consumer lag rises during the burst then drains at a steady rate.
- **C. Read-heavy** — 95 % reads with cache on vs off; shows hit ratio and DB QPS difference.
- **D. Spike** — 0 → peak in 5 s; shows edge/gateway limits, HAProxy distribution, shed rate, recovery time.
- **Browser mini-mode** (optional, educational): Web Workers fire ~10k requests to show browser-side limits and HTTP/2 multiplexing; clearly labelled as not a load test.

**Live panels:** target vs achieved RPS, p50/p95/p99, status code split (2xx/429/503/5xx), per-replica distribution (HAProxy), per-shard QPS heatmap, PgBouncer waiting clients, consumer lag, outbox age, cache hit ratio, event-loop lag per replica.

**Acceptance criteria:** zero 5xx caused by our code (only 429/503 by design); every 202 eventually persisted exactly once (count in DB == accepted count); lag returns to 0 within the computed drain time; run summary stored in `load_test_runs`.

---

## S3. Duplicate / retry storm
Clients retry aggressively after timeouts. **Mechanism:** idempotency keys, retry budgets, jittered backoff in the frontend interceptor honouring `Retry-After`. **Switch:** "naive client" (immediate retries) vs "good client". **Proof:** server load multiplier and duplicate count = 0.

## S4. Cache stampede / thundering herd
Hot key expires under 5k RPS. **Switch:** protection off → DB spike; on → single-flight + stale-while-revalidate + TTL jitter. **Proof:** DB queries per expiry ≈ 1 with protection.

## S5. Hot shard / hot key
One "celebrity" account receives 50 % of writes. **Mechanism:** per-logical-shard metrics, heatmap; mitigations: move logical shard to the less busy node; split account into N sub-ledgers (write sharding) with aggregate on read. **Proof:** p99 for other accounts recovers.

## S6. Live resharding
Move logical shard L between nodes during a load test (see HLD §5). **Proof:** no lost or duplicated rows (checksums per logical shard before/after), only brief 503s for L.

## S7. Network partition, replica lag and CAP
Toxiproxy/`network disconnect` between primary and replica, async vs sync replication, read policies strong / eventual / read-your-writes. **Proof:** UI shows stale reads under eventual, blocked writes under sync during partition, RYW token behaviour.

## S8. Poison message → DLQ → replay
A malformed event (switch injects one) fails N times → DLQ with error headers; UI lists DLQ, fix toggle, replay. **Proof:** partition not blocked; replayed event processed once.

## S9. Downstream outage and cascading failure
PSP slow/down. **Mechanism:** timeouts, circuit breaker, bulkhead (PSP calls can't eat all concurrency), fallback (accept as `PENDING` and process later). **Proof:** read endpoints stay fast while PSP is down.

## S10. Big file upload, CDN and sharing
Multipart presigned upload of a 1 GB file with simulated disconnect (resume from last part); share link with expiry and max downloads; CDN hit/miss on public asset. **Proof:** resumed upload checksum matches; `X-Cache-Status: HIT` on second request; expired link → 410.

## S11. 1M-row CSV through dataflow-hub
Object storage + `COPY` staging + set-based SQL validation/dedup. **Proof:** constant worker memory regardless of file size; throughput rows/s shown; retry of a failed job produces identical outputs (idempotent).

## S12. Zero-downtime rolling deploy
Restart scale-api replicas one by one during S2 mode A. **Proof:** zero 5xx, zero dropped connections (graceful drain).

## S13. Distributed lock with fencing tokens
Extend the existing backend concurrency demo: a lock holder pauses (GC/stop-the-world simulated) past lease expiry; second holder gets the lock; storage rejects the stale holder's write because its fencing token is lower. **Proof:** no lost update.

## S14. Noisy neighbour (multi-tenant fairness)
Tenant A floods; tenant B's latency must stay stable. **Mechanism:** per-tenant token buckets, per-tenant consumer concurrency caps / weighted fair queueing in BullMQ (group keys). **Proof:** B's p99 unchanged within tolerance.

## S15. Cross-shard transfer: saga vs 2PC
Transfer between accounts on different shards. Saga path with compensation; 2PC path where the coordinator is killed after `PREPARE` → locks held, rows blocked until manual resolution. **Proof:** saga always converges; 2PC demonstrates why it is avoided.

---

## Scenario run contract (API)

```
POST /scale/scenarios/{id}/runs        { faults: {...}, params: {...} }  → 202 { runId }
GET  /scale/scenarios/runs/{runId}     → status, timeline, verdict, invariants
GET  /scale/scenarios/runs/{runId}/stream   (SSE) → step | metric | invariant | done
POST /scale/chaos/toxics               admin only; CHAOS_ENABLED=true
```
