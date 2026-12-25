import type { ValueTransformer } from 'typeorm';

/** PostgreSQL bigint arrives as text; our values are far below the safe limit. */
export const bigintToNumber: ValueTransformer = {
  from: (value: string | null) => (value === null ? null : Number(value)),
  to: (value: number) => value,
};
