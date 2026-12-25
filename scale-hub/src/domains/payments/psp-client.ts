import { config } from '../../config';

/**
 * Client for the payment service provider (mock-psp in Docker).
 *
 * The key rule: anything other than a definite answer is `unknown`.
 * A timeout or 5xx after we sent the request does NOT mean "not charged".
 */
export type ChargeOutcome =
  | { kind: 'succeeded'; pspRef: string }
  | { kind: 'declined'; code: string }
  | { kind: 'unknown'; reason: string };

export type LookupOutcome = ChargeOutcome | { kind: 'not_found' };

interface PspCharge {
  id: string;
  status: 'succeeded' | 'declined';
  decline_code?: string;
}

function fromCharge(body: PspCharge): ChargeOutcome {
  return body.status === 'succeeded'
    ? { kind: 'succeeded', pspRef: body.id }
    : { kind: 'declined', code: body.decline_code ?? 'declined' };
}

export async function chargePsp(
  pspKey: string, amountMinor: number, currency: string, baseUrl = config.PSP_URL, timeoutMs = config.PSP_TIMEOUT_MS,
): Promise<ChargeOutcome> {
  try {
    const res = await fetch(`${baseUrl}/charges`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idempotency_key: pspKey, amount_minor: amountMinor, currency }),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.status === 200 || res.status === 402) return fromCharge((await res.json()) as PspCharge);
    return { kind: 'unknown', reason: `psp_http_${res.status}` };
  } catch (err) {
    const name = (err as Error).name;
    return { kind: 'unknown', reason: name === 'TimeoutError' ? 'psp_timeout' : 'psp_unreachable' };
  }
}

export async function lookupPsp(pspKey: string, baseUrl = config.PSP_URL, timeoutMs = config.PSP_TIMEOUT_MS): Promise<LookupOutcome> {
  try {
    const res = await fetch(`${baseUrl}/charges/${encodeURIComponent(pspKey)}`, { signal: AbortSignal.timeout(timeoutMs) });
    if (res.status === 404) return { kind: 'not_found' };
    if (res.status === 200) return fromCharge((await res.json()) as PspCharge);
    return { kind: 'unknown', reason: `psp_http_${res.status}` };
  } catch (err) {
    return { kind: 'unknown', reason: (err as Error).name === 'TimeoutError' ? 'psp_timeout' : 'psp_unreachable' };
  }
}
