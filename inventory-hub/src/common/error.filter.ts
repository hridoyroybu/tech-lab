import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';
import { OptimisticLockVersionMismatchError, QueryFailedError } from 'typeorm';
import { DomainError, isConnectionError } from './errors';

interface ErrorBody { code: string; message: string; details?: string[] }

/** Express refused the request before it reached a controller: body too large, unknown encoding. */
function isClientError(err: unknown): err is Error & { status: number } {
  const e = err as { status?: unknown; expose?: unknown };
  return err instanceof Error && e.expose === true && typeof e.status === 'number' && e.status >= 400 && e.status < 500;
}

/** One place that decides how every error looks to the client. */
@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(ErrorFilter.name);

  catch(err: unknown, host: ArgumentsHost): void {
    const res = host.switchToHttp().getResponse<Response>();
    if (res.headersSent) return;
    const { status, body } = this.describe(err);
    if (status >= 500 && status !== 503) this.logger.error(err instanceof Error ? err.stack : String(err));
    if (status === 503) res.setHeader('Retry-After', '5');
    res.status(status).json({ error: body });
  }

  private describe(err: unknown): { status: number; body: ErrorBody } {
    if (err instanceof DomainError) return { status: err.status, body: { code: err.code, message: err.message } };
    if (err instanceof HttpException) return this.describeHttp(err);
    if (isClientError(err)) {
      const message = err.status === 413 ? 'The request is too large.' : err.message;
      return { status: err.status, body: { code: 'INVALID_INPUT', message } };
    }
    if (err instanceof OptimisticLockVersionMismatchError) {
      return { status: 409, body: { code: 'CHANGED_MEANWHILE', message: 'Someone else changed this record. Reload and try again.' } };
    }
    if (isConnectionError(err)) {
      return { status: 503, body: { code: 'DATABASE_UNAVAILABLE', message: 'A database is not reachable right now. Please try again shortly.' } };
    }
    if (err instanceof QueryFailedError) {
      const code = (err.driverError as { code?: string }).code;
      if (code === '23505') return { status: 409, body: { code: 'ALREADY_EXISTS', message: 'Already exists: that code, SKU or email is in use.' } };
      if (code === '23503') return { status: 409, body: { code: 'IN_USE', message: 'Not possible: other records still use this one.' } };
      if (code === '40P01' || code === '55P03') {
        return { status: 409, body: { code: 'BUSY', message: 'Someone else is changing the same data. Please try again.' } };
      }
      if (code === '22021') return { status: 400, body: { code: 'INVALID_INPUT', message: 'The text contains a character that cannot be stored.' } };
      if (code === '23514') return { status: 409, body: { code: 'RULE_BROKEN', message: 'The database refused this: it would break a stock rule.' } };
    }
    return { status: 500, body: { code: 'INTERNAL', message: 'Something went wrong on the server.' } };
  }

  /** Validation errors arrive as a list of messages; show the first and keep the rest. */
  private describeHttp(err: HttpException): { status: number; body: ErrorBody } {
    const payload = err.getResponse();
    const raw = typeof payload === 'string' ? payload : (payload as { message?: string | string[] }).message;
    const details = Array.isArray(raw) ? raw : undefined;
    const message = details?.[0] ?? (typeof raw === 'string' ? raw : err.message);
    const status = err.getStatus();
    return { status, body: { code: status === 400 ? 'INVALID_INPUT' : 'HTTP_' + status, message, ...(details && { details }) } };
  }
}
