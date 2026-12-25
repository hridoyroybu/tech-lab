export class HttpError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = 'HttpError';
  }
}

export const badRequest = (message: string, details?: unknown) => new HttpError(400, 'VALIDATION_ERROR', message, details);
export const notFound = (what: string) => new HttpError(404, 'NOT_FOUND', `${what} not found`);
export const conflict = (code: string, message: string) => new HttpError(409, code, message);
export const unprocessable = (code: string, message: string) => new HttpError(422, code, message);
export const unavailable = (message: string) => new HttpError(503, 'UNAVAILABLE', message);

/** Raised by a shard node's trigger when a row's logical shard isn't owned there. */
export const WRONG_SHARD_SQLSTATE = 'SH001';
export function isWrongShard(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === WRONG_SHARD_SQLSTATE;
}

/** Raised while a logical shard is frozen for the final step of a move (writes refused briefly). */
export const SHARD_FROZEN_SQLSTATE = 'SH002';
export function isShardFrozen(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { code?: string }).code === SHARD_FROZEN_SQLSTATE;
}
