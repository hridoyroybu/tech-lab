import { LabError } from './postgres-lab-errors';

// ─────────────────────────────────────────────────────────────
// Input checks for the PostgreSQL lab write side. Pure functions with no
// database access, so they can be unit-tested on their own. Each one
// returns a clean value or throws LabError(400) with a message the user
// sees as-is.
// ─────────────────────────────────────────────────────────────

export type Body = Record<string, unknown>;

export const CODE = /^[A-Z0-9][A-Z0-9_-]{1,23}$/;
export const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SEGMENTS = ['consumer', 'business', 'enterprise'];
export const PRIORITIES = ['standard', 'expedite', 'vip'];
export const STOCK_MODES = ['receive', 'remove', 'count'];
export const MAX_LINES = 20;

/** Required, trimmed text of at most `max` characters. */
export function text(body: Body, field: string, label: string, max = 80): string {
  const v = body[field];
  if (typeof v !== 'string' || !v.trim()) throw new LabError(400, `${label} is required.`);
  const s = v.trim();
  if (s.length > max) throw new LabError(400, `${label} must be at most ${max} characters.`);
  return s;
}

/** Optional text: missing, null or blank becomes null. */
export function optionalText(body: Body, field: string, max = 200): string | null {
  const v = body[field];
  if (v === undefined || v === null || v === '') return null;
  if (typeof v !== 'string') throw new LabError(400, `${field} must be text.`);
  const s = v.trim();
  if (s.length > max) throw new LabError(400, `${field} must be at most ${max} characters.`);
  return s || null;
}

/** A code such as WH-DHK or SKU-LAP-14: upper-cased, 2-24 characters. */
export function code(value: unknown, label: string): string {
  const s = typeof value === 'string' ? value.trim().toUpperCase() : '';
  if (!CODE.test(s)) {
    throw new LabError(400, `${label} must be 2-24 characters: letters, digits, "-" or "_" (e.g. WH-DHK).`);
  }
  return s;
}

/** A whole number between min and max (inclusive). Numeric strings are accepted. */
export function int(body: Body, field: string, label: string, min: number, max: number): number {
  const v = Number(body[field]);
  if (!Number.isInteger(v) || v < min || v > max) {
    throw new LabError(400, `${label} must be a whole number between ${min} and ${max}.`);
  }
  return v;
}

/** A price between 0 and 1,000,000, rounded to cents. */
export function money(body: Body, field: string, label: string): number {
  const v = Number(body[field]);
  if (!Number.isFinite(v) || v < 0 || v > 1_000_000) {
    throw new LabError(400, `${label} must be between 0 and 1,000,000.`);
  }
  return Math.round(v * 100) / 100;
}

/** One of a fixed list of values (case-sensitive). */
export function oneOf(body: Body, field: string, label: string, allowed: string[]): string {
  const v = body[field];
  if (typeof v !== 'string' || !allowed.includes(v)) {
    throw new LabError(400, `${label} must be one of: ${allowed.join(', ')}.`);
  }
  return v;
}

/** Throws 404 when an UPDATE/DELETE/SELECT touched no row. */
export function notFound(rowCount: number | null, what: string): void {
  if (!rowCount) throw new LabError(404, `${what} not found.`);
}

export interface CustomerFields { name: string; email: string; segment: string; city: string }

/** Customer form: name, email (lower-cased), segment, city. */
export function customerFields(body: Body): CustomerFields {
  const name = text(body, 'name', 'Name');
  const email = text(body, 'email', 'Email', 120).toLowerCase();
  if (!EMAIL.test(email)) throw new LabError(400, 'Email is not valid.');
  const segment = oneOf(body, 'segment', 'Segment', SEGMENTS);
  const city = text(body, 'city', 'City', 60);
  return { name, email, segment, city };
}

export interface LineInput { sku: string; quantity: number }

/** Order lines: 1-20 lines; the same SKU twice is merged into one line. */
export function orderLines(body: Body): LineInput[] {
  const raw = body['lines'];
  if (!Array.isArray(raw) || raw.length === 0) throw new LabError(400, 'An order needs at least one line.');
  if (raw.length > MAX_LINES) throw new LabError(400, `An order can have at most ${MAX_LINES} lines.`);
  // Same SKU twice is merged: order_items has UNIQUE (order_id, sku).
  const merged = new Map<string, number>();
  for (const item of raw as Body[]) {
    const sku = code(item?.['sku'], 'SKU');
    const qty = int(item ?? {}, 'quantity', `Quantity for ${sku}`, 1, 100_000);
    merged.set(sku, (merged.get(sku) ?? 0) + qty);
  }
  return [...merged].map(([sku, quantity]) => ({ sku, quantity }));
}

/** Optional order date in YYYY-MM-DD form; missing means "today" (null). */
export function orderDate(body: Body): string | null {
  const v = body['orderDate'];
  if (v === undefined || v === null || v === '') return null;
  // Date.parse alone is not enough: it rolls 2026-02-30 over to March 2.
  // Round-trip the date so only real calendar days get through to Postgres.
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v) || Number.isNaN(Date.parse(v))
      || new Date(v).toISOString().slice(0, 10) !== v) {
    throw new LabError(400, 'Order date must look like 2026-12-31.');
  }
  return v;
}

/**
 * New on-hand number after a stock move: receive adds, remove subtracts,
 * count sets the exact number.
 */
export function nextOnHand(mode: string, onHand: number, quantity: number): number {
  if (mode === 'receive') return onHand + quantity;
  if (mode === 'remove') return onHand - quantity;
  return quantity;
}
