import '../support/env';
import assert from 'node:assert/strict';
import { Readable, Writable } from 'node:stream';
import { describe, it } from 'node:test';
import { CsvError } from 'csv-parse';
import { parse } from 'csv-parse/sync';
import { utf8FileName } from '../../src/lib/file-name';
import { applyTransforms, BadHeaderError, detectDelimiter, processCsv, type ProcessCsvOptions, validateRecord } from '../../src/services/csv-processor.service';

/** Collects what is written. `slow` makes the writer fall behind, so the processor has to wait for it. */
function sink(slow = false) {
  const chunks: string[] = [];
  const stream = new Writable({
    highWaterMark: 64,
    write(chunk, _encoding, done) {
      chunks.push(chunk.toString());
      if (slow) setImmediate(done); else done();
    },
  });
  return { stream, rows: () => parse(chunks.join(''), { columns: true }) as Record<string, string>[] };
}

/** Processes this text and returns the counts and both result files. */
async function run(text: string, options: Partial<ProcessCsvOptions> = {}, slow = false) {
  const valid = sink(slow), invalid = sink(slow);
  const bytes = Buffer.from(text);
  const chunks = Array.from({ length: Math.ceil(bytes.length / 4096) }, (_, i) => bytes.subarray(i * 4096, (i + 1) * 4096));
  const stats = await processCsv({
    input: Readable.from(chunks), totalBytes: bytes.length, processingType: 'validation', rules: {},
    validOut: valid.stream, invalidOut: invalid.stream, ...options,
  });
  return { stats, valid: valid.rows(), invalid: invalid.rows() };
}

describe('validation', () => {
  it('puts good and bad rows in separate files, with the reason next to a bad row', async () => {
    const { stats, valid, invalid } = await run('name,email,age\nAda,ada@example.com,36\nBob,not-an-email,40\n,carol@example.com,x\n', {
      rules: { requiredFields: ['name'], emailFields: ['email'], numericFields: ['age'] },
    });

    assert.deepEqual(stats, { totalRows: 3, validRows: 1, invalidRows: 2 });
    assert.deepEqual(valid, [{ name: 'Ada', email: 'ada@example.com', age: '36' }]);
    assert.equal(invalid[0]!['_error'], 'Invalid email: email');
    assert.match(invalid[1]!['_error']!, /Missing required field: name.*Invalid number: age/);
  });

  it('allows an empty value when the column is not required', () => {
    assert.deepEqual(validateRecord({ email: '', age: '' }, { emailFields: ['email'], numericFields: ['age'] }), []);
  });

  it('a row with too few or too many values is a bad row, not a failed file', async () => {
    const { stats, invalid } = await run('id,email,amount\n1,a@x.io,10\n2,b@x.io\n3,c@x.io,30,EXTRA\n4,d@x.io,40\n');

    assert.deepEqual(stats, { totalRows: 4, validRows: 2, invalidRows: 2 });
    assert.deepEqual(invalid.map(row => row['_error']), [
      'Row has 2 values, the header has 3 (line 3)',
      'Row has 4 values, the header has 3 (line 4)',
    ]);
  });
});

describe('finding duplicates', () => {
  const dedup = { processingType: 'dedup' as const };

  it('compares the email column, ignoring spaces and capitals', async () => {
    const { stats, invalid } = await run('email\na@x.io\n A@X.IO \nb@x.io\n\n', dedup);

    assert.deepEqual(stats, { totalRows: 3, validRows: 2, invalidRows: 1 });
    assert.match(invalid[0]!['_error']!, /Duplicate row for email/);
  });

  it('compares whole rows when there is no email column', async () => {
    const { stats, invalid } = await run('id,name\n1,Ada\n2,Bob\n1, ada \n', dedup);

    assert.deepEqual(stats, { totalRows: 3, validRows: 2, invalidRows: 1 });
    assert.match(invalid[0]!['_error']!, /Duplicate row for all columns/);
  });
});

describe('cleaning', () => {
  it('removes spaces and writes emails in small letters', () => {
    assert.deepEqual(applyTransforms({ name: '  Ada ', email: ' ADA@X.IO ' }, {}, true), { name: 'Ada', email: 'ada@x.io' });
  });
});

describe('reading files', () => {
  it('finds the separator from the first line', () => {
    assert.equal(detectDelimiter('a,b,c\n1,2,3'), ',');
    assert.equal(detectDelimiter('\uFEFFa;b;c\r\n1,5;2;3'), ';');
    assert.equal(detectDelimiter('a\tb\tc\n'), '\t');
    assert.equal(detectDelimiter('"x;y",b,c\n'), ',', 'separators inside quotes do not count');
    assert.equal(detectDelimiter('single'), ',');
  });

  it('splits files with another separator into columns', async () => {
    assert.deepEqual((await run('id;email\n1;a@x.io\n', { delimiter: ';' })).valid, [{ id: '1', email: 'a@x.io' }]);
  });

  it('refuses a broken file, and a header with the same column twice', async () => {
    await assert.rejects(run('a,b\n1,2\n"unterminated,3\n'), CsvError);
    await assert.rejects(run('email,name,email\na@x.io,Ada,b@x.io\n'), (err: Error) =>
      err instanceof BadHeaderError && /"email" appears twice/.test(err.message));
  });

  it('repairs file names in other languages', () => {
    const name = 'গ্রাহক-ডেটা.csv';
    assert.equal(utf8FileName(Buffer.from(name, 'utf8').toString('latin1')), name);
    assert.equal(utf8FileName(name), name, 'a correct name stays');
    assert.equal(utf8FileName('café.csv'), 'café.csv', 'a real Latin-1 name stays');
  });
});

describe('large files', () => {
  it('writes every row exactly once, even when the disk is slow', async () => {
    const rows = Array.from({ length: 20_000 }, (_, i) => `${i},${i % 10 === 0 ? '' : `user${i}@example.com`}`);
    const { stats, valid, invalid } = await run(`id,email\n${rows.join('\n')}\n`, { rules: { requiredFields: ['email'] } }, true);

    assert.deepEqual(stats, { totalRows: 20_000, validRows: 18_000, invalidRows: 2_000 });
    assert.deepEqual([valid.length, invalid.length], [18_000, 2_000]);
  });

  it('reports progress, and stops when the job is cancelled', async () => {
    const seen: number[] = [];
    const onProgress = async (percent: number) => {
      seen.push(percent);
      if (seen.length === 3) throw new Error('cancelled');
    };
    const text = `id\n${Array.from({ length: 5_000 }, (_, i) => i).join('\n')}\n`;

    await assert.rejects(run(text, { progressIntervalMs: 0, onProgress }, true), /cancelled/);
    assert.equal(seen.length, 3);
    assert.ok(seen.every(p => p >= 0 && p <= 99), seen.join());
  });
});
