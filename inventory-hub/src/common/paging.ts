import { Transform, Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { InvalidInputError } from './errors';

/**
 * "Continue after this row". With page numbers the database must count past
 * every earlier row; with a cursor it jumps straight there using the index, so
 * page 500 is as fast as page 1. It also works across shards.
 */
export class Cursor {
  constructor(readonly createdAt: Date, readonly id: string) {}

  static parse(text: unknown): Cursor | undefined {
    if (text === undefined || text === '') return undefined;
    const [time, id] = Buffer.from(String(text), 'base64url').toString().split('|');
    const createdAt = new Date(Number(time));
    if (!id || !(createdAt.getTime() >= 0)) throw new InvalidInputError('Invalid page cursor.');
    return new Cursor(createdAt, id);
  }

  toString(): string { return Buffer.from(`${this.createdAt.getTime()}|${this.id}`).toString('base64url'); }
}

export class PageQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 20;
  @IsOptional() @Transform(({ value }) => Cursor.parse(value)) cursor?: Cursor;
}

export interface Page<T> {
  items: T[];
  total: number;
  nextCursor: string | null;
  /** Shards that could not answer, so the user knows the list is incomplete. */
  unavailableShards: number[];
}

/** Each shard sends its newest rows; this keeps the newest of all of them. */
export function mergeNewest<T extends { createdAt: Date }>(
  lists: T[][], limit: number, idOf: (row: T) => string,
): { items: T[]; nextCursor: string | null } {
  const all = lists.flat().sort((a, b) =>
    b.createdAt.getTime() - a.createdAt.getTime() || (idOf(a) < idOf(b) ? 1 : -1));
  const items = all.slice(0, limit);
  const last = items.at(-1);
  return { items, nextCursor: all.length > limit && last ? new Cursor(last.createdAt, idOf(last)).toString() : null };
}
