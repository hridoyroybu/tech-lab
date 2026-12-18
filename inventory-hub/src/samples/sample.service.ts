import { Injectable, Logger } from '@nestjs/common';
import { IsIn } from 'class-validator';
import { QueryFailedError } from 'typeorm';
import { ConflictError } from '../common/errors';
import { DatabaseService } from '../database/database.service';
import { ImportJob } from '../database/entities';
import { SampleImporter } from './sample-importer';

/** 0 = only remove everything. */
export const SAMPLE_SIZES = [0, 1_000, 20_000, 100_000] as const;

export class ImportSampleDto {
  @IsIn(SAMPLE_SIZES, { message: `Orders must be one of: ${SAMPLE_SIZES.join(', ')}.` }) orders: number;
}

/** The API puts a job in the table; the worker takes it out and does the work. */
@Injectable()
export class SampleService {
  private readonly logger = new Logger(SampleService.name);

  constructor(private readonly databases: DatabaseService, private readonly importer: SampleImporter) {}

  async latest(): Promise<ImportJob | null> {
    return (await this.jobs()).findOne({ where: {}, order: { jobId: 'DESC' } });
  }

  async request(orders: number): Promise<ImportJob> {
    const jobs = await this.jobs();
    try {
      return await jobs.save(jobs.create({ orderCount: orders, status: 'queued', message: 'Waiting for the worker' }));
    } catch (err) {
      const code = err instanceof QueryFailedError && (err.driverError as { code?: string }).code;
      if (code === '23505') throw new ConflictError('Sample data is already being loaded.', 'IMPORT_RUNNING');
      throw err;
    }
  }

  /** Worker start-up: a job that says "running" was cut off by a restart. */
  async failInterrupted(): Promise<void> {
    await (await this.jobs()).update({ status: 'running' }, {
      status: 'failed', finishedAt: new Date(), message: 'The worker was stopped halfway, so the data is incomplete. Please load it again.',
    });
  }

  /** Worker: does one waiting job, if there is one. */
  async runNext(): Promise<boolean> {
    const jobs = await this.jobs();
    const job = await jobs.findOne({ where: { status: 'queued' } });
    if (!job) return false;
    await jobs.update({ jobId: job.jobId }, { status: 'running', message: 'Starting' });
    try {
      if (job.orderCount === 0) await this.importer.clear();
      else await this.importer.load(job.orderCount, async (progress, message) => { await jobs.update({ jobId: job.jobId }, { progress, message }); });
      const message = job.orderCount ? `Loaded ${job.orderCount.toLocaleString('en-US')} orders` : 'All inventory data was removed';
      await jobs.update({ jobId: job.jobId }, { status: 'done', progress: 100, message, finishedAt: new Date() });
    } catch (err) {
      this.logger.error(err instanceof Error ? err.stack : String(err));
      await jobs.update({ jobId: job.jobId }, {
        status: 'failed', finishedAt: new Date(), message: 'Loading failed, so the data is incomplete. Please load it again.',
      });
    }
    return true;
  }

  private async jobs() { return (await this.databases.catalog()).getRepository(ImportJob); }
}
