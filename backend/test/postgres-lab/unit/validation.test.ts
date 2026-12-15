// UNIT — PostgreSQL lab input checks. Pure functions: no database, no config.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { LabError } from '../../../src/lib/postgres-lab-errors';
import {
  MAX_LINES,
  code, customerFields, int, money, nextOnHand, notFound, oneOf, optionalText, orderDate, orderLines, text,
} from '../../../src/lib/postgres-lab-validation';

/** Asserts fn throws a LabError with this status and a message matching `message`. */
function rejects400(fn: () => unknown, message: RegExp, status = 400): void {
  assert.throws(fn, (err: unknown) => {
    assert.ok(err instanceof LabError, 'expected a LabError');
    assert.equal(err.status, status);
    assert.match(err.message, message);
    return true;
  });
}

describe('text()', () => {
  test('trims and returns the value', () => {
    assert.equal(text({ name: '  Dhaka DC  ' }, 'name', 'Name'), 'Dhaka DC');
  });
  test('missing, blank or non-string is "required"', () => {
    for (const v of [undefined, null, '', '   ', 42, {}]) {
      rejects400(() => text({ name: v }, 'name', 'Name'), /^Name is required\.$/);
    }
  });
  test('enforces the max length after trimming', () => {
    assert.equal(text({ n: ' ' + 'a'.repeat(10) + ' ' }, 'n', 'N', 10), 'a'.repeat(10));
    rejects400(() => text({ n: 'a'.repeat(11) }, 'n', 'N', 10), /at most 10 characters/);
  });
});

describe('optionalText()', () => {
  test('missing, null and empty become null', () => {
    assert.equal(optionalText({}, 'note'), null);
    assert.equal(optionalText({ note: null }, 'note'), null);
    assert.equal(optionalText({ note: '' }, 'note'), null);
    assert.equal(optionalText({ note: '   ' }, 'note'), null);
  });
  test('trims text and rejects non-text or too long', () => {
    assert.equal(optionalText({ note: ' fragile ' }, 'note'), 'fragile');
    rejects400(() => optionalText({ note: 5 }, 'note'), /note must be text/);
    rejects400(() => optionalText({ note: 'x'.repeat(201) }, 'note'), /at most 200/);
  });
});

describe('code()', () => {
  test('upper-cases and trims valid codes', () => {
    assert.equal(code(' wh-dhk ', 'Storage code'), 'WH-DHK');
    assert.equal(code('SKU_1', 'SKU'), 'SKU_1');
    assert.equal(code('AB', 'SKU'), 'AB');                 // 2 chars: minimum
    assert.equal(code('A'.repeat(24), 'SKU'), 'A'.repeat(24)); // 24 chars: maximum
  });
  test('rejects bad codes with an example in the message', () => {
    for (const v of ['A', 'A'.repeat(25), '-AB', 'WH DHK', 'WH.DHK', 'ÄB', '', null, 12]) {
      rejects400(() => code(v, 'Storage code'), /Storage code must be 2-24 characters.*e\.g\. WH-DHK/);
    }
  });
});

describe('int()', () => {
  test('accepts whole numbers and numeric strings in range', () => {
    assert.equal(int({ q: 5 }, 'q', 'Q', 1, 10), 5);
    assert.equal(int({ q: '7' }, 'q', 'Q', 1, 10), 7);
    assert.equal(int({ q: 1 }, 'q', 'Q', 1, 10), 1);
    assert.equal(int({ q: 10 }, 'q', 'Q', 1, 10), 10);
  });
  test('rejects decimals, out of range and non-numbers', () => {
    for (const v of [0, 11, 2.5, 'abc', undefined, NaN, Infinity]) {
      rejects400(() => int({ q: v }, 'q', 'Quantity', 1, 10), /Quantity must be a whole number between 1 and 10\./);
    }
  });
});

describe('money()', () => {
  test('rounds to cents', () => {
    assert.equal(money({ p: 9.999 }, 'p', 'Price'), 10);
    assert.equal(money({ p: '145.5' }, 'p', 'Price'), 145.5);
    assert.equal(money({ p: 0 }, 'p', 'Price'), 0);
    assert.equal(money({ p: 1_000_000 }, 'p', 'Price'), 1_000_000);
  });
  test('rejects negative, too large and non-numbers', () => {
    for (const v of [-0.01, 1_000_000.01, 'free', Infinity]) {
      rejects400(() => money({ p: v }, 'p', 'Unit price'), /Unit price must be between 0 and 1,000,000/);
    }
  });
});

describe('oneOf()', () => {
  test('accepts listed values only (case-sensitive)', () => {
    assert.equal(oneOf({ s: 'vip' }, 's', 'Priority', ['standard', 'vip']), 'vip');
    rejects400(() => oneOf({ s: 'VIP' }, 's', 'Priority', ['standard', 'vip']), /Priority must be one of: standard, vip\./);
    rejects400(() => oneOf({}, 's', 'Priority', ['standard']), /must be one of/);
  });
});

describe('notFound()', () => {
  test('throws 404 when no row was touched', () => {
    assert.doesNotThrow(() => notFound(1, 'Order X'));
    rejects400(() => notFound(0, 'Order ORD-1'), /^Order ORD-1 not found\.$/, 404);
    rejects400(() => notFound(null, 'Order ORD-1'), /not found/, 404);
  });
});

describe('customerFields()', () => {
  const valid = { name: 'Aster Retail', email: ' Supply@Aster.Example ', segment: 'business', city: 'Chittagong' };
  test('returns clean fields and lower-cases the email', () => {
    assert.deepEqual(customerFields(valid), {
      name: 'Aster Retail', email: 'supply@aster.example', segment: 'business', city: 'Chittagong',
    });
  });
  test('rejects a bad email, an unknown segment and a long city', () => {
    rejects400(() => customerFields({ ...valid, email: 'not-an-email' }), /Email is not valid/);
    rejects400(() => customerFields({ ...valid, segment: 'gov' }), /Segment must be one of: consumer, business, enterprise/);
    rejects400(() => customerFields({ ...valid, city: 'x'.repeat(61) }), /City must be at most 60/);
  });
});

describe('orderLines()', () => {
  test('normalises SKUs and merges the same SKU into one line', () => {
    const lines = orderLines({ lines: [
      { sku: 'sku-lap-14', quantity: 2 },
      { sku: 'SKU-DCK-USB', quantity: '1' },
      { sku: 'SKU-LAP-14', quantity: 3 },
    ] });
    assert.deepEqual(lines, [
      { sku: 'SKU-LAP-14', quantity: 5 },
      { sku: 'SKU-DCK-USB', quantity: 1 },
    ]);
  });
  test('needs 1 to 20 lines', () => {
    rejects400(() => orderLines({}), /at least one line/);
    rejects400(() => orderLines({ lines: [] }), /at least one line/);
    rejects400(() => orderLines({ lines: 'SKU-1' }), /at least one line/);
    const many = Array.from({ length: MAX_LINES + 1 }, (_, i) => ({ sku: `SKU-${i}`, quantity: 1 }));
    rejects400(() => orderLines({ lines: many }), /at most 20 lines/);
  });
  test('names the SKU when its quantity is wrong', () => {
    rejects400(() => orderLines({ lines: [{ sku: 'SKU-A1', quantity: 0 }] }), /Quantity for SKU-A1 must be a whole number between 1 and 100000/);
    rejects400(() => orderLines({ lines: [null] }), /SKU must be 2-24/);
  });
});

describe('orderDate()', () => {
  test('missing means today (null); a valid date passes through', () => {
    assert.equal(orderDate({}), null);
    assert.equal(orderDate({ orderDate: '' }), null);
    assert.equal(orderDate({ orderDate: '2026-12-31' }), '2026-12-31');
  });
  test('rejects other formats and impossible dates', () => {
    // 2026-02-30 / 2026-04-31: Date.parse accepts these (rolls over), Postgres does not.
    for (const v of ['31-12-2026', '2026/12/31', '2026-13-01', '2026-12-31T00:00', 20261231, '2026-02-30', '2026-04-31']) {
      rejects400(() => orderDate({ orderDate: v }), /Order date must look like 2026-12-31/);
    }
  });
});

describe('nextOnHand()', () => {
  test('receive adds, remove subtracts, count sets', () => {
    assert.equal(nextOnHand('receive', 8, 2), 10);
    assert.equal(nextOnHand('remove', 8, 2), 6);
    assert.equal(nextOnHand('count', 8, 2), 2);
    assert.equal(nextOnHand('count', 8, 0), 0);
  });
});
