// UNIT — how PostgreSQL lab errors become HTTP responses.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LabError, toHttpError } from '../../../src/lib/postgres-lab-errors';

describe('toHttpError()', () => {
  test('LabError keeps its status and message', () => {
    assert.deepEqual(toHttpError(new LabError(409, 'WH-DHK still holds stock.')), {
      status: 409, body: { error: 'WH-DHK still holds stock.' },
    });
  });

  test('unique violation (23505) → 409 "Already exists" with the detail', () => {
    const err = { code: '23505', detail: 'Key (sku)=(SKU-1) already exists.' };
    assert.deepEqual(toHttpError(err), {
      status: 409, body: { error: 'Already exists. Key (sku)=(SKU-1) already exists.' },
    });
  });

  test('foreign key violation (23503) → 409 "Still used by other rows"', () => {
    assert.deepEqual(toHttpError({ code: '23503' }), {
      status: 409, body: { error: 'Still used by other rows.' },
    });
  });

  test('check violation (23514) → 400 naming the rule', () => {
    assert.deepEqual(toHttpError({ code: '23514', constraint: 'inventory_check' }), {
      status: 400, body: { error: 'Rule "inventory_check" was broken.' },
    });
    assert.deepEqual(toHttpError({ code: '23514' }), {
      status: 400, body: { error: 'Rule "check" was broken.' },
    });
  });

  test('anything else is not mapped (the route re-throws it as a 500)', () => {
    assert.equal(toHttpError(new Error('connection lost')), null);
    assert.equal(toHttpError({ code: '40P01' }), null); // deadlock
    assert.equal(toHttpError(null), null);
    assert.equal(toHttpError(undefined), null);
  });
});
