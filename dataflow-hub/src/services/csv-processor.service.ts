import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { Readable, Transform, Writable } from 'stream';
import { once } from 'events';
import { pipeline } from 'stream/promises';
import { parse, Options as ParseOptions } from 'csv-parse';
import { stringify, Stringifier } from 'csv-stringify';
import { config } from '../config';
import { Job, ProcessingType } from '../types';
import { pool } from '../db/pool';

export interface CsvStats {
  totalRows: number;
  validRows: number;
  invalidRows: number;
}

export interface ProcessJobResult extends CsvStats {
  processedRows: number;
  success: boolean;
  outputs: ProcessedOutput[];
  error?: string;
}

export interface ProcessedOutput {
  fileType: 'clean' | 'invalid';
  fileName: string;   // name offered on download
  filePath: string;   // where it lives on disk
  rows: number;
}

export interface ValidationRules {
  requiredFields?: string[];
  emailFields?: string[];
  numericFields?: string[];
  uniqueBy?: string[];
  transforms?: {
    trim?: boolean;
    lowercaseFields?: string[];
    uppercaseFields?: string[];
  };
}

export interface ProcessCsvOptions {
  input: Readable;
  /** Size of the input in bytes — progress is bytes read / totalBytes. */
  totalBytes: number;
  processingType: ProcessingType;
  rules: ValidationRules;
  validOut: Writable;
  invalidOut: Writable;
  /**
   * Called at most once per `progressIntervalMs` with 0–99. It is awaited, so
   * it may do I/O; throwing from it aborts processing (used for cancellation).
   */
  onProgress?: (percent: number) => Promise<void>;
  progressIntervalMs?: number;
  /** Column separator. Default `,`. See `detectDelimiter`. */
  delimiter?: string;
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Separators we recognise. Excel in many European locales saves CSV with `;`. */
const DELIMITERS = [',', ';', '\t', '|'] as const;

/**
 * Guess the column separator from the header line: the candidate that appears
 * most often outside quotes wins; `,` when there is a tie or none appears.
 * Only the header is used — it is the one line we know has every column.
 */
export function detectDelimiter(sample: string): string {
  const counts = new Map<string, number>(DELIMITERS.map(d => [d, 0]));
  let inQuotes = false;
  for (const ch of sample.replace(/^\uFEFF/, '')) {
    if (ch === '"') inQuotes = !inQuotes;
    else if (!inQuotes && (ch === '\n' || ch === '\r')) break;
    else if (!inQuotes && counts.has(ch)) counts.set(ch, counts.get(ch)! + 1);
  }
  let best = ',';
  for (const [delimiter, count] of counts) {
    if (count > counts.get(best)!) best = delimiter;
  }
  return best;
}

/** What the parser hands to the loop: the row, and why its shape is wrong (if it is). */
interface ParsedRow {
  record: Record<string, string>;
  shapeError?: string;
}

/**
 * Stream a CSV from `input`, validate/transform every row, and write valid and
 * invalid rows to two outputs.
 *
 * Correctness properties (each one was a bug in the previous implementation):
 * - Rows are consumed with `for await`, so exactly one loop reads the parser —
 *   no overlapping async `readable` handlers, no write-after-end.
 * - Writes respect backpressure: if an output buffer is full we wait for
 *   `drain`, so memory stays flat regardless of file size.
 * - Outputs are only ended after the last row is written, and we wait until
 *   they are fully flushed before returning.
 * - Dedup keeps a SHA-1 digest (28 chars) per key instead of the raw key, so
 *   memory per row is small and fixed. Upload size (MAX_FILE_SIZE) bounds the
 *   number of rows, so the set is bounded too.
 * - A row with too few or too many values is an *invalid row* (with the reason),
 *   not a reason to fail the whole file. Only a file the parser can't read at
 *   all (e.g. a quote that never closes) fails the job.
 */
export async function processCsv(opts: ProcessCsvOptions): Promise<CsvStats> {
  const {
    input, totalBytes, processingType, rules, validOut, invalidOut,
    onProgress, progressIntervalMs = 500, delimiter = ',',
  } = opts;

  const requiredFields = rules.requiredFields ?? [];
  const emailFields = rules.emailFields ?? [];
  const numericFields = rules.numericFields ?? [];
  // Without `uniqueBy`: compare the email column if there is one, otherwise the whole row.
  let uniqueBy: string[] | null = rules.uniqueBy?.length ? rules.uniqueBy : null;
  const seenKeys = new Set<string>();

  let bytesRead = 0;
  const counter = new Transform({
    transform(chunk: Buffer, _enc, cb) {
      bytesRead += chunk.length;
      cb(null, chunk);
    },
  });

  // The header, exactly as in the file. Both outputs use it, so every output
  // row has every column, even when the row itself was too short.
  let header: string[] = [];
  const parser = parse({
    columns: (names: string[]) => {
      const repeated = names.find((name, i) => names.indexOf(name) !== i);
      if (repeated !== undefined) throw new BadHeaderError(`Column "${repeated}" appears twice in the header`);
      return (header = names);
    },
    skip_empty_lines: true,
    bom: true,
    delimiter,
    // Keep rows whose number of values doesn't match the header; on_record
    // marks them so they end up in the invalid file with a clear reason.
    relax_column_count: true,
    on_record: ((record: Record<string, string>, context: { error?: { record?: unknown[]; columns?: unknown[] }; lines: number }): ParsedRow => {
      const problem = context.error;
      if (!problem) return { record };
      const got = problem.record?.length ?? 0;
      const expected = problem.columns?.length ?? 0;
      return { record, shapeError: `Row has ${got} values, the header has ${expected} (line ${context.lines})` };
    }) as ParseOptions['on_record'],
  });
  // Forward upstream errors into the parser so the `for await` below rejects.
  input.on('error', err => parser.destroy(err));
  counter.on('error', err => parser.destroy(err));
  input.pipe(counter).pipe(parser);

  const validStringifier = stringify();
  const invalidStringifier = stringify();
  let validHeaderWritten = false;
  let invalidHeaderWritten = false;
  const cells = (row: Record<string, string>) => header.map(column => row[column] ?? '');
  const validDone = pipeline(validStringifier, validOut);
  const invalidDone = pipeline(invalidStringifier, invalidOut);
  // If an output fails mid-run (e.g. disk full) these reject before we await
  // them; a no-op handler prevents an unhandled-rejection crash. The error
  // still surfaces: pipeline destroys the stringifier, which rejects the
  // pending write/drain inside the loop, and `await` below re-throws.
  validDone.catch(() => undefined);
  invalidDone.catch(() => undefined);

  let totalRows = 0;
  let validRows = 0;
  let invalidRows = 0;
  let lastProgressAt = Date.now();

  try {
    for await (const { record, shapeError } of parser as AsyncIterable<ParsedRow>) {
      totalRows++;

      const processed = applyTransforms(record, rules, processingType === 'transform');
      const errors = validateRecord(processed, { requiredFields, emailFields, numericFields });
      if (shapeError) errors.unshift(shapeError);

      if (processingType === 'dedup') {
        uniqueBy ??= header.includes('email') ? ['email'] : header;
        const keyName = rules.uniqueBy?.length || uniqueBy.length === 1 ? uniqueBy.join(' + ') : 'all columns';
        const parts = uniqueBy.map(field => String(processed[field] ?? '').trim().toLowerCase());
        if (parts.every(part => part === '')) {
          errors.push(`Missing dedup key: ${uniqueBy.join(', ')}`);
        } else {
          const digest = crypto.createHash('sha1').update(parts.join('\u0000')).digest('base64');
          if (seenKeys.has(digest)) {
            errors.push(`Duplicate row for ${keyName}`);
          } else {
            seenKeys.add(digest);
          }
        }
      }

      if (errors.length === 0) {
        validRows++;
        if (!validHeaderWritten) {
          validHeaderWritten = true;
          await writeWithBackpressure(validStringifier, header);
        }
        await writeWithBackpressure(validStringifier, cells(processed));
      } else {
        invalidRows++;
        if (!invalidHeaderWritten) {
          invalidHeaderWritten = true;
          await writeWithBackpressure(invalidStringifier, [...header, '_error']);
        }
        await writeWithBackpressure(invalidStringifier, [...cells(processed), errors.join('; ')]);
      }

      if (onProgress && Date.now() - lastProgressAt >= progressIntervalMs) {
        lastProgressAt = Date.now();
        const percent = totalBytes > 0 ? Math.min(99, Math.floor((bytesRead / totalBytes) * 100)) : 0;
        await onProgress(percent);
      }
    }

    validStringifier.end();
    invalidStringifier.end();
    await Promise.all([validDone, invalidDone]);
  } catch (err) {
    // Stop reading and tear down outputs; swallow their secondary errors so
    // the original error is the one reported.
    input.destroy();
    validStringifier.destroy();
    invalidStringifier.destroy();
    await Promise.allSettled([validDone, invalidDone]);
    throw err;
  }

  return { totalRows, validRows, invalidRows };
}

async function writeWithBackpressure(stream: Stringifier, row: string[]): Promise<void> {
  if (!stream.write(row)) {
    await once(stream, 'drain');
  }
}

export function applyTransforms(
  record: Record<string, string>,
  rules: ValidationRules,
  forceDefaultTransform: boolean,
): Record<string, string> {
  const result: Record<string, string> = { ...record };
  const transforms = rules.transforms ?? {};

  if (forceDefaultTransform || transforms.trim) {
    for (const key of Object.keys(result)) {
      result[key] = String(result[key] ?? '').trim();
    }
  }

  const lowercaseFields = transforms.lowercaseFields ?? (forceDefaultTransform ? ['email'] : []);
  for (const field of lowercaseFields) {
    if (result[field] !== undefined) result[field] = String(result[field]).toLowerCase();
  }

  const uppercaseFields = transforms.uppercaseFields ?? [];
  for (const field of uppercaseFields) {
    if (result[field] !== undefined) result[field] = String(result[field]).toUpperCase();
  }

  return result;
}

export function validateRecord(
  record: Record<string, string>,
  rules: Pick<ValidationRules, 'requiredFields' | 'emailFields' | 'numericFields'>,
): string[] {
  const errors: string[] = [];

  for (const field of rules.requiredFields ?? []) {
    if (!String(record[field] ?? '').trim()) {
      errors.push(`Missing required field: ${field}`);
    }
  }

  for (const field of rules.emailFields ?? []) {
    const value = String(record[field] ?? '').trim();
    if (value && !EMAIL_RE.test(value)) {
      errors.push(`Invalid email: ${field}`);
    }
  }

  for (const field of rules.numericFields ?? []) {
    const value = String(record[field] ?? '').trim();
    if (value && Number.isNaN(Number(value))) {
      errors.push(`Invalid number: ${field}`);
    }
  }

  return errors;
}

/** Output locations for a job. Derived from the job id, so every retry targets the same files. */
export function outputPathsFor(job: Pick<Job, 'id' | 'file_name'>) {
  const downloadBase = path.basename(job.file_name, path.extname(job.file_name)) || 'output';
  return {
    clean: {
      filePath: path.join(config.PROCESSED_DIR, `${job.id}_valid.csv`),
      fileName: `${downloadBase}_valid.csv`,
    },
    invalid: {
      filePath: path.join(config.PROCESSED_DIR, `${job.id}_invalid.csv`),
      fileName: `${downloadBase}_invalid.csv`,
    },
  };
}

export class CsvProcessorService {
  constructor() {
    if (!fs.existsSync(config.PROCESSED_DIR)) {
      fs.mkdirSync(config.PROCESSED_DIR, { recursive: true });
    }
  }

  /**
   * Process a job's uploaded file. Outputs are written to `*.tmp` files and
   * renamed into place only after a successful run, so a retry after a crash
   * never sees (or serves) half-written results.
   */
  async processJob(job: Job, onProgress: (percent: number) => Promise<void>): Promise<ProcessJobResult> {
    const inputFilePath = job.original_file_path;
    if (!fs.existsSync(inputFilePath)) {
      throw new InputFileMissingError(inputFilePath);
    }

    const outputs = outputPathsFor(job);
    const validTmp = `${outputs.clean.filePath}.tmp`;
    const invalidTmp = `${outputs.invalid.filePath}.tmp`;

    const { size } = await fs.promises.stat(inputFilePath);
    const delimiter = detectDelimiter(await readStart(inputFilePath, 64 * 1024));

    let stats: CsvStats;
    try {
      stats = await processCsv({
        input: fs.createReadStream(inputFilePath),
        totalBytes: size,
        delimiter,
        processingType: job.processing_type,
        rules: (job.validation_rules ?? {}) as ValidationRules,
        validOut: fs.createWriteStream(validTmp),
        invalidOut: fs.createWriteStream(invalidTmp),
        onProgress,
      });
    } catch (err) {
      await removeQuietly([validTmp, invalidTmp]);
      throw err;
    }

    const produced: ProcessedOutput[] = [];
    if (stats.validRows > 0) {
      await fs.promises.rename(validTmp, outputs.clean.filePath);
      produced.push({ fileType: 'clean', ...outputs.clean, rows: stats.validRows });
    } else {
      await removeQuietly([validTmp, outputs.clean.filePath]);
    }
    if (stats.invalidRows > 0) {
      await fs.promises.rename(invalidTmp, outputs.invalid.filePath);
      produced.push({ fileType: 'invalid', ...outputs.invalid, rows: stats.invalidRows });
    } else {
      await removeQuietly([invalidTmp, outputs.invalid.filePath]);
    }

    return {
      ...stats,
      processedRows: stats.totalRows,
      success: true,
      outputs: produced,
    };
  }

  /**
   * Record result files. Upserts on (job_id, file_type) so a retried job never
   * gets duplicate rows, and removes rows for file types the latest run did
   * not produce.
   */
  async saveProcessedFiles(jobId: string, outputs: ProcessedOutput[]): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');

      for (const output of outputs) {
        const { size } = await fs.promises.stat(output.filePath);
        await client.query(
          `INSERT INTO processed_files (job_id, file_type, file_name, file_path, file_size)
           VALUES ($1, $2, $3, $4, $5)
           ON CONFLICT (job_id, file_type) DO UPDATE
             SET file_name = EXCLUDED.file_name,
                 file_path = EXCLUDED.file_path,
                 file_size = EXCLUDED.file_size,
                 created_at = NOW()`,
          [jobId, output.fileType, output.fileName, output.filePath, size],
        );
      }

      await client.query(
        `DELETE FROM processed_files WHERE job_id = $1 AND NOT (file_type = ANY($2::text[]))`,
        [jobId, outputs.map(o => o.fileType)],
      );

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

/** The header row can't be used (e.g. a column name appears twice) — retrying cannot help. */
export class BadHeaderError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BadHeaderError';
  }
}

/** The uploaded file is gone — retrying cannot help. */
export class InputFileMissingError extends Error {
  constructor(filePath: string) {
    super(`Input file ${path.basename(filePath)} not found`);
    this.name = 'InputFileMissingError';
  }
}

/** The first `maxBytes` of a file as text (enough to see the header line). */
async function readStart(filePath: string, maxBytes: number): Promise<string> {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(maxBytes);
    const { bytesRead } = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}

export async function removeQuietly(paths: string[]): Promise<void> {
  await Promise.all(paths.map(p => fs.promises.rm(p, { force: true }).catch(() => undefined)));
}

export const csvProcessor = new CsvProcessorService();
