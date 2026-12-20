// Config is loaded at import time by the services — give it what it needs.
process.env['DATABASE_URL'] ??= 'postgresql://test:test@127.0.0.1:1/test';
process.env['GATEWAY_HMAC_SECRET'] ??= 'test-secret';
process.env['LOG_LEVEL'] = 'error';

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { parse } from 'csv-parse/sync';
import { CsvError } from 'csv-parse';
import { processCsv, validateRecord, applyTransforms, detectDelimiter, BadHeaderError } from '../src/services/csv-processor.service';
import { utf8FileName } from '../src/lib/file-name';

/**
 * Writable that collects text. `slow` completes each write asynchronously,
 * which together with the tiny buffer makes write() return false and forces
 * the drain/backpressure path. (setImmediate rather than setTimeout: Windows
 * rounds short timers up to ~15 ms, which made the suite take 20 s.)
 */
function sink(slow = false) {
  const chunks: string[] = [];
  const stream = new Writable({
    highWaterMark: 64,
    write(chunk, _enc, cb) {
      chunks.push(chunk.toString());
      if (slow) setImmediate(cb);
      else cb();
    },
  });
  return { stream, text: () => chunks.join('') };
}

function csvInput(text: string) {
  return { input: Readable.from([Buffer.from(text)]), totalBytes: Buffer.byteLength(text) };
}

test('validation splits valid and invalid rows and annotates errors', async () => {
  const valid = sink();
  const invalid = sink();
  const stats = await processCsv({
    ...csvInput('name,email,age\nAda,ada@example.com,36\nBob,not-an-email,40\n,carol@example.com,x\n'),
    processingType: 'validation',
    rules: { requiredFields: ['name'], emailFields: ['email'], numericFields: ['age'] },
    validOut: valid.stream,
    invalidOut: invalid.stream,
  });

  assert.deepEqual(stats, { totalRows: 3, validRows: 1, invalidRows: 2 });
  const validRows = parse(valid.text(), { columns: true });
  assert.equal(validRows.length, 1);
  assert.equal(validRows[0].name, 'Ada');

  const invalidRows = parse(invalid.text(), { columns: true });
  assert.equal(invalidRows[0]._error, 'Invalid email: email');
  assert.match(invalidRows[1]._error, /Missing required field: name/);
  assert.match(invalidRows[1]._error, /Invalid number: age/);
});

test('dedup marks later duplicates (case/space-insensitive) as invalid', async () => {
  const valid = sink();
  const invalid = sink();
  const stats = await processCsv({
    ...csvInput('email\na@x.io\n A@X.IO \nb@x.io\n\n'),
    processingType: 'dedup',
    rules: {},
    validOut: valid.stream,
    invalidOut: invalid.stream,
  });
  assert.deepEqual(stats, { totalRows: 3, validRows: 2, invalidRows: 1 });
  assert.match(invalid.text(), /Duplicate row for email/);
});

test('transform trims all fields and lowercases email by default', () => {
  const out = applyTransforms({ name: '  Ada ', email: ' ADA@X.IO ' }, {}, true);
  assert.deepEqual(out, { name: 'Ada', email: 'ada@x.io' });
});

test('validateRecord ignores empty optional fields', () => {
  assert.deepEqual(validateRecord({ email: '', age: '' }, { emailFields: ['email'], numericFields: ['age'] }), []);
});

test('large input through slow outputs: every row written once, nothing after end', async () => {
  const rows = 20_000;
  // Every 10th row has no email → invalid, so both outputs are exercised.
  let text = 'id,email\n';
  for (let i = 0; i < rows; i++) text += `${i},${i % 10 === 0 ? '' : `user${i}@example.com`}\n`;

  const valid = sink();
  const invalid = sink(true); // slow writer forces the drain/backpressure path
  const stats = await processCsv({
    input: Readable.from(splitIntoChunks(text, 4096)),
    totalBytes: Buffer.byteLength(text),
    processingType: 'validation',
    rules: { requiredFields: ['email'] },
    validOut: valid.stream,
    invalidOut: invalid.stream,
  });

  assert.deepEqual(stats, { totalRows: rows, validRows: rows * 0.9, invalidRows: rows * 0.1 });
  assert.equal(parse(valid.text(), { columns: true }).length, stats.validRows);
  assert.equal(parse(invalid.text(), { columns: true }).length, stats.invalidRows);
});

test('progress is reported between 0 and 99 and an onProgress error aborts processing', async () => {
  let text = 'id\n';
  for (let i = 0; i < 5_000; i++) text += `${i}\n`;
  const seen: number[] = [];

  await assert.rejects(
    processCsv({
      input: Readable.from(splitIntoChunks(text, 512)),
      totalBytes: Buffer.byteLength(text),
      processingType: 'validation',
      rules: {},
      validOut: sink(true).stream, // slow, so the loop runs long enough for progress ticks
      invalidOut: sink().stream,
      progressIntervalMs: 0,
      onProgress: async (p) => {
        seen.push(p);
        if (seen.length === 3) throw new Error('cancelled');
      },
    }),
    /cancelled/,
  );
  assert.equal(seen.length, 3);
  assert.ok(seen.every(p => p >= 0 && p <= 99));
});

test('malformed CSV rejects with a CsvError (treated as non-retryable by the worker)', async () => {
  await assert.rejects(
    processCsv({
      ...csvInput('a,b\n1,2\n"unterminated,3\n'),
      processingType: 'validation',
      rules: {},
      validOut: sink().stream,
      invalidOut: sink().stream,
    }),
    (err: Error) => err instanceof CsvError,
  );
});

test('a row with too few or too many values is an invalid row, not a failed file', async () => {
  const valid = sink();
  const invalid = sink();
  const stats = await processCsv({
    ...csvInput('id,email,amount\n1,a@x.io,10\n2,b@x.io\n3,c@x.io,30,EXTRA\n4,d@x.io,40\n'),
    processingType: 'validation',
    rules: {},
    validOut: valid.stream,
    invalidOut: invalid.stream,
  });
  assert.deepEqual(stats, { totalRows: 4, validRows: 2, invalidRows: 2 });
  const bad = parse(invalid.text(), { columns: true }) as Record<string, string>[];
  assert.equal(bad[0]._error, 'Row has 2 values, the header has 3 (line 3)');
  assert.equal(bad[1]._error, 'Row has 4 values, the header has 3 (line 4)');
  assert.equal(bad[1].amount, '30');
});

test('detectDelimiter picks the separator of the header line', () => {
  assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
  assert.equal(detectDelimiter('\uFEFFa;b;c\r\n1,5;2;3'), ';');
  assert.equal(detectDelimiter('a\tb\tc\n'), '\t');
  assert.equal(detectDelimiter('"x;y",b,c\n'), ',', 'separators inside quotes do not count');
  assert.equal(detectDelimiter('single'), ',');
});

test('semicolon files are split into columns', async () => {
  const valid = sink();
  const stats = await processCsv({
    ...csvInput('id;email\n1;a@x.io\n'),
    delimiter: ';',
    processingType: 'validation',
    rules: { requiredFields: ['email'] },
    validOut: valid.stream,
    invalidOut: sink().stream,
  });
  assert.deepEqual(stats, { totalRows: 1, validRows: 1, invalidRows: 0 });
  assert.match(valid.text(), /^id,email\n1,a@x.io/);
});

test('dedup without rules and without an email column compares whole rows', async () => {
  const invalid = sink();
  const stats = await processCsv({
    ...csvInput('id,name\n1,Ada\n2,Bob\n1, ada \n'),
    processingType: 'dedup',
    rules: {},
    validOut: sink().stream,
    invalidOut: invalid.stream,
  });
  assert.deepEqual(stats, { totalRows: 3, validRows: 2, invalidRows: 1 });
  assert.match(invalid.text(), /Duplicate row for all columns/);
});

test('utf8FileName repairs names that multer read as Latin-1', () => {
  const sent = 'গ্রাহক-ডেটা.csv';
  assert.equal(utf8FileName(Buffer.from(sent, 'utf8').toString('latin1')), sent);
  assert.equal(utf8FileName('plain.csv'), 'plain.csv');
  assert.equal(utf8FileName('café.csv'), 'café.csv', 'real Latin-1 names stay');
  assert.equal(utf8FileName(sent), sent, 'already correct names stay');
});

test('a header with the same column twice fails clearly instead of losing a column', async () => {
  await assert.rejects(
    processCsv({
      ...csvInput('email,name,email\na@x.io,Ada,b@x.io\n'),
      processingType: 'validation',
      rules: {},
      validOut: sink().stream,
      invalidOut: sink().stream,
    }),
    (err: Error) => err instanceof BadHeaderError && /"email" appears twice/.test(err.message),
  );
});

function splitIntoChunks(text: string, size: number): Buffer[] {
  const buf = Buffer.from(text);
  const out: Buffer[] = [];
  for (let i = 0; i < buf.length; i += size) out.push(buf.subarray(i, i + size));
  return out;
}
