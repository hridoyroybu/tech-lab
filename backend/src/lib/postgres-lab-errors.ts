// Errors for the PostgreSQL lab and how they become HTTP responses.
// No imports on purpose: unit tests can load this without a database or config.

/** An error the user should see, with the HTTP status to send. */
export class LabError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
  }
}

export interface HttpError { status: number; body: { error: string } }

/**
 * Maps a LabError or a known Postgres constraint error to a 4xx response.
 * Returns null for anything else (a real bug), which the caller re-throws
 * so it ends up as a 500.
 */
export function toHttpError(err: unknown): HttpError | null {
  if (err instanceof LabError) {
    return { status: err.status, body: { error: err.message } };
  }
  const pg = err as { code?: string; detail?: string; constraint?: string } | null;
  switch (pg?.code) {
    case '23505': // unique_violation
      return { status: 409, body: { error: `Already exists. ${pg.detail ?? ''}`.trim() } };
    case '23503': // foreign_key_violation
      return { status: 409, body: { error: `Still used by other rows. ${pg.detail ?? ''}`.trim() } };
    case '23514': // check_violation
      return { status: 400, body: { error: `Rule "${pg.constraint ?? 'check'}" was broken.` } };
    default:
      return null;
  }
}
