import { Request, Response, NextFunction } from 'express';
import { AppError } from '../lib/errors';
import { logger } from '../lib/logger';

/**
 * Global Express error handler for DataFlowHub.
 *
 * - Known errors (AppError subclasses): returns structured JSON with the error's
 *   code, message, and optional details. Status code comes from the error itself.
 * - Unknown errors: logged with full stack trace but returned to the client as a
 *   generic 500 with no internal details — prevents leaking implementation info.
 *
 * Every error response includes the request's correlation ID so the caller can
 * reference it in support tickets or logs.
 */
export function errorHandler(err: Error, _req: Request, res: Response, _next: NextFunction): void {
  const requestId = res.locals.requestId ?? 'unknown';

  if (err instanceof AppError) {
    logger.warn(`[${err.code}] ${err.message}`, {
      requestId,
      statusCode: err.statusCode,
      code: err.code,
      details: err.details,
    });

    res.status(err.statusCode).json({
      error: {
        code: err.code,
        message: err.message,
        ...(err.details && { details: err.details }),
        requestId,
      },
    });
    return;
  }

  // Unknown / unexpected error — log full stack, return sanitized response
  logger.error(`Unhandled error: ${err.message}`, {
    requestId,
    stack: err.stack,
  });

  res.status(500).json({
    error: {
      code: 'INTERNAL_ERROR',
      message: 'An unexpected error occurred',
      requestId,
    },
  });
}
