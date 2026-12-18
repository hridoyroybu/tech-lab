import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsEmail, IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Code, OptionalText, Price, Text, WholeNumber } from '../common/validation';
import { SEGMENTS, type Segment } from '../database/entities';

export class UpdateProductDto {
  @Text('Name') name: string;
  @Text('Category', 40) category: string;
  @Price('Unit price') unitPrice: number;
  @WholeNumber('Reorder point', 0, 1_000_000) reorderPoint: number;
  /** The version you were editing. If someone saved in between, you get a 409. */
  @IsOptional() @IsInt() version?: number;
}

export class CreateProductDto extends UpdateProductDto {
  @Code('SKU') sku: string;
}

export class SaveCustomerDto {
  @Text('Name') name: string;
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toLowerCase() : value))
  @IsEmail({}, { message: 'Enter a valid email address.' })
  email: string;
  @IsIn(SEGMENTS, { message: `Segment must be one of: ${SEGMENTS.join(', ')}.` }) segment: Segment;
  @Text('City', 60) city: string;
  @IsOptional() @IsInt() version?: number;
}

export class ProductQuery {
  @IsOptional() @Transform(({ value }) => value === 'true') @IsBoolean() archived: boolean = false;
}

export class CustomerQuery {
  @OptionalText('Search', 80) q?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit: number = 20;
  @IsOptional() @Type(() => Number) @IsInt() @Min(0) @Max(1_000_000) offset: number = 0;
}
