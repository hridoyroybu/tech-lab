import { applyDecorators, ValidationPipe } from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsInt, IsISO8601, IsNotEmpty, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';

/**
 * Reused field rules, so every request class spells them the same way.
 * Inside applyDecorators the rules are checked from top to bottom.
 */

const trim = () => Transform(({ value }) => (typeof value === 'string' ? value.trim() : value));

export const Text = (label: string, max = 120) => applyDecorators(
  trim(),
  IsString({ message: `${label} is required.` }),
  IsNotEmpty({ message: `${label} is required.` }),
  MaxLength(max, { message: `${label} can have at most ${max} characters.` }),
);

export const OptionalText = (label: string, max = 300) => applyDecorators(
  Transform(({ value }) => (typeof value === 'string' ? value.trim() || undefined : value ?? undefined)),
  IsOptional(),
  IsString({ message: `${label} must be text.` }),
  MaxLength(max, { message: `${label} can have at most ${max} characters.` }),
);

export const CODE_MAX = 24;

/** Codes people type: upper-cased, 2-24 letters, digits or dashes. */
export const Code = (label: string) => applyDecorators(
  Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value)),
  Matches(/^[A-Z0-9][A-Z0-9-]{0,22}[A-Z0-9]$/, { message: `${label} must be 2-24 characters: letters, digits or dashes.` }),
);

export const WholeNumber = (label: string, min: number, max: number) => applyDecorators(
  IsInt({ message: `${label} must be a whole number.` }),
  Min(min, { message: `${label} must be at least ${min}.` }),
  Max(max, { message: `${label} can be at most ${max}.` }),
);

export const Price = (label: string) => applyDecorators(
  IsNumber({ maxDecimalPlaces: 2 }, { message: `${label} must be a number with at most 2 decimals.` }),
  Min(0, { message: `${label} cannot be negative.` }),
  Max(1_000_000, { message: `${label} can be at most 1000000.` }),
);

/** A real calendar day like 2026-12-15 (2026-02-31 is refused). */
export const IsDay = (label: string) => applyDecorators(
  IsISO8601({ strict: true }, { message: `${label} must be a valid date (YYYY-MM-DD).` }),
  // ISO 8601 also allows "2026-W01-1" (a week), which the database does not understand.
  Matches(/^\d{4}-\d{2}-\d{2}$/, { message: `${label} must be a valid date (YYYY-MM-DD).` }),
);

/** Same settings everywhere: unknown fields are refused, query strings become numbers. */
export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    stopAtFirstError: true,
  });
}
