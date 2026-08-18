import fs from 'fs';
import path from 'path';
import { parse } from 'csv-parse';
import { stringify } from 'csv-stringify';
import { config } from '../config';
import { Job, JobStatus } from '../types';
import { pool } from '../db/pool';

export interface ProcessJobResult {
  totalRows: number;
  processedRows: number;
  validRows: number;
  invalidRows: number;
  success: boolean;
  error?: string;
}

interface ValidationRules {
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

export class CsvProcessorService {
  constructor() {
    if (!fs.existsSync(config.PROCESSED_DIR)) {
      fs.mkdirSync(config.PROCESSED_DIR, { recursive: true });
    }
  }

  async processJob(jobId: string, updateProgress: (progress: number) => Promise<void>): Promise<ProcessJobResult> {
    const client = await pool.connect();
    let job: Job;
    try {
      const { rows } = await client.query('SELECT * FROM jobs WHERE id = $1', [jobId]);
      if (rows.length === 0) throw new Error(`Job ${jobId} not found`);
      job = rows[0];
      
    } finally {
      client.release();
    }

    const rules = (job.validation_rules ?? {}) as ValidationRules;
    const requiredFields = rules.requiredFields ?? [];
    const emailFields = rules.emailFields ?? [];
    const numericFields = rules.numericFields ?? [];
    const uniqueBy = rules.uniqueBy?.length ? rules.uniqueBy : ['email'];
    const seenKeys = new Set<string>();

    const inputFilePath = job.original_file_path;
    if (!fs.existsSync(inputFilePath)) {
      throw new Error(`File ${inputFilePath} not found`);
    }

    // Determine output files
    const baseName = path.basename(inputFilePath, path.extname(inputFilePath));
    const validFilePath = path.join(config.PROCESSED_DIR, `${baseName}_valid.csv`);
    const invalidFilePath = path.join(config.PROCESSED_DIR, `${baseName}_invalid.csv`);

    let totalRows = 0;
    let validRows = 0;
    let invalidRows = 0;

    // Get total rows first to calculate progress (this is simplified, might be slow for huge files)
    // A more efficient way is to estimate based on file size
    const stats = fs.statSync(inputFilePath);
    const estimatedRows = Math.floor(stats.size / 100); // Assume avg 100 bytes per row

    return new Promise((resolve, reject) => {
      const parser = parse({ columns: true, skip_empty_lines: true });
      const validStringifier = stringify({ header: true });
      const invalidStringifier = stringify({ header: true });

      const validStream = fs.createWriteStream(validFilePath);
      const invalidStream = fs.createWriteStream(invalidFilePath);

      validStringifier.pipe(validStream);
      invalidStringifier.pipe(invalidStream);

      parser.on('readable', async () => {
        let record;
        while ((record = parser.read()) !== null) {
          totalRows++;
          
          const processedRecord = this.applyTransforms(record, rules, job.processing_type === 'transform');
          const errors = this.validateRecord(processedRecord, {
            requiredFields,
            emailFields,
            numericFields,
          });

          if (job.processing_type === 'dedup') {
            const key = uniqueBy.map(field => String(processedRecord[field] ?? '').trim().toLowerCase()).join('|');
            if (!key || key.split('|').every(part => part === '')) {
              errors.push(`Missing dedup key: ${uniqueBy.join(', ')}`);
            } else if (seenKeys.has(key)) {
              errors.push(`Duplicate row for ${uniqueBy.join(' + ')}`);
            } else {
              seenKeys.add(key);
            }
          }

          const isValid = errors.length === 0;

          if (isValid) {
            validRows++;
            validStringifier.write(processedRecord);
          } else {
            invalidRows++;
            invalidStringifier.write({ ...processedRecord, _error: errors.join('; ') });
          }

          // Update progress every 100 rows
          if (totalRows % 100 === 0) {
             // Avoid division by zero
             const estimatedProgress = estimatedRows > 0 ? Math.min(99, Math.floor((totalRows / estimatedRows) * 100)) : 50;
             await updateProgress(estimatedProgress);
          }
        }
      });

      parser.on('error', (err) => {
        reject(err);
      });

      parser.on('end', async () => {
        validStringifier.end();
        invalidStringifier.end();

        // Wait for streams to finish
        await Promise.all([
          new Promise<void>(resolve => validStream.on('finish', () => resolve())),
          new Promise<void>(resolve => invalidStream.on('finish', () => resolve()))
        ]);

        resolve({
          totalRows,
          processedRows: totalRows,
          validRows,
          invalidRows,
          success: true
        });
      });

      fs.createReadStream(inputFilePath).pipe(parser);
    });
  }

  private applyTransforms(record: Record<string, string>, rules: ValidationRules, forceDefaultTransform: boolean) {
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

  private validateRecord(
    record: Record<string, string>,
    rules: Pick<ValidationRules, 'requiredFields' | 'emailFields' | 'numericFields'>
  ): string[] {
    const errors: string[] = [];

    for (const field of rules.requiredFields ?? []) {
      if (!String(record[field] ?? '').trim()) {
        errors.push(`Missing required field: ${field}`);
      }
    }

    for (const field of rules.emailFields ?? []) {
      const value = String(record[field] ?? '').trim();
      if (value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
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

  async saveProcessedFiles(jobId: string, baseName: string, validRows: number, invalidRows: number): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      
      if (validRows > 0) {
        const validPath = path.join(config.PROCESSED_DIR, `${baseName}_valid.csv`);
        const stats = fs.statSync(validPath);
        await client.query(
          `INSERT INTO processed_files (job_id, file_type, file_name, file_path, file_size)
           VALUES ($1, 'clean', $2, $3, $4)`,
          [jobId, `${baseName}_valid.csv`, validPath, stats.size]
        );
      }

      if (invalidRows > 0) {
        const invalidPath = path.join(config.PROCESSED_DIR, `${baseName}_invalid.csv`);
        const stats = fs.statSync(invalidPath);
        await client.query(
          `INSERT INTO processed_files (job_id, file_type, file_name, file_path, file_size)
           VALUES ($1, 'invalid', $2, $3, $4)`,
          [jobId, `${baseName}_invalid.csv`, invalidPath, stats.size]
        );
      }

      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

export const csvProcessor = new CsvProcessorService();
