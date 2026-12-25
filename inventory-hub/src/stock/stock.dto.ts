import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { Code, OptionalText, WholeNumber } from '../common/validation';
import { STOCK_MODES, type StockMode } from '../database/entities';

export class MoveStockDto {
  @Code('Storage') storageId: string;
  @Code('SKU') sku: string;
  @IsIn(STOCK_MODES, { message: `Mode must be one of: ${STOCK_MODES.join(', ')}.` }) mode: StockMode;
  @WholeNumber('Quantity', 0, 1_000_000) quantity: number;
  @OptionalText('Note') note?: string;
}

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || undefined : undefined));

export class StockQuery {
  @upper() @OptionalText('Storage', 24) storageId?: string;
  @upper() @OptionalText('SKU', 24) sku?: string;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200) limit: number = 100;
}
