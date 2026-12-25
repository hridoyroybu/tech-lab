/**
 * Errors the user should see. Services throw these; ErrorFilter turns them
 * into an HTTP response. Anything else becomes a plain "500 Internal error".
 */
export class DomainError extends Error {
  constructor(readonly status: number, readonly code: string, message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export class InvalidInputError extends DomainError {
  constructor(message: string) { super(400, 'INVALID_INPUT', message); }
}

export class ForbiddenError extends DomainError {
  constructor(message: string, code = 'FORBIDDEN') { super(403, code, message); }
}

export class NotFoundError extends DomainError {
  constructor(what: string) { super(404, 'NOT_FOUND', `${what} not found.`); }
}

/** The request is valid but breaks a business rule right now. */
export class ConflictError extends DomainError {
  constructor(message: string, code = 'CONFLICT') { super(409, code, message); }
}

/** A database cannot be reached. */
export class DatabaseUnavailableError extends DomainError {
  constructor(readonly database: string, override readonly cause?: unknown) {
    super(503, 'DATABASE_UNAVAILABLE',
      `The database "${database}" is not reachable right now. Please try again shortly.`);
  }
}

const CONNECTION_CODES = new Set([
  'ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EAI_AGAIN', 'ETIMEDOUT', 'EHOSTUNREACH', 'EPIPE',
  '57P01', '57P02', '57P03', // PostgreSQL shutting down / starting up
  '08000', '08001', '08003', '08006',
]);

/** True when an error means "could not talk to the database" (not "the query was wrong"). */
export function isConnectionError(err: unknown): boolean {
  if (err instanceof DatabaseUnavailableError) return true;
  const e = err as { code?: string; message?: string; driverError?: unknown; errors?: unknown[] } | null;
  if (!e) return false;
  if (e.code && CONNECTION_CODES.has(e.code)) return true;
  if (e.driverError && e.driverError !== err && isConnectionError(e.driverError)) return true;
  if (Array.isArray(e.errors) && e.errors.some(isConnectionError)) return true;
  return /timeout exceeded when trying to connect|Connection terminated|connection timeout|client was closed/i.test(e.message ?? '');
}
