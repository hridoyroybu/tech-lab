import { applyDecorators } from '@nestjs/common';
import { Transform, Type } from 'class-transformer';
import { ArrayMaxSize, ArrayMinSize, ArrayUnique, IsArray, IsIn, IsInt, IsOptional, Matches, ValidateNested } from 'class-validator';
import { PageQuery } from '../common/paging';
import { Code, IsDay, OptionalText, Text, WholeNumber } from '../common/validation';
import { ORDER_STATUSES, PRIORITIES, type OrderStatus, type Priority } from '../database/entities';

const upper = () => Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() || undefined : value));
const emptyIsMissing = () => Transform(({ value }) => (value === '' ? undefined : value));

export class OrderLineDto {
  @Code('SKU') sku: string;
  @WholeNumber('Quantity', 1, 10_000) quantity: number;
}

const OrderLines = () => applyDecorators(
  Type(() => OrderLineDto),
  IsArray({ message: 'Add at least one product.' }),
  ArrayMinSize(1, { message: 'Add at least one product.' }),
  ArrayMaxSize(20, { message: 'An order can have at most 20 products.' }),
  ArrayUnique((l: OrderLineDto) => l?.sku, { message: 'Each product can appear only once per order.' }),
  ValidateNested({ each: true }),
);

export class UpdateOrderDto {
  @Text('Customer', 40) customerId: string;
  @IsIn(PRIORITIES, { message: `Priority must be one of: ${PRIORITIES.join(', ')}.` }) priority: Priority;
  @IsOptional() @IsDay('Order date') orderDate?: string;
  @OptionalText('Note') note?: string;
  @OrderLines() lines: OrderLineDto[];
  @IsOptional() @IsInt() version?: number;
}

export class CreateOrderDto extends UpdateOrderDto {
  @upper() @Matches(/^[A-Z]{3}$/, { message: 'Choose a region.' }) regionId: string;
}

export class OrderQuery extends PageQuery {
  /** Order id ("DHK-ORD-1042" or just "1042") or part of a customer name. */
  @OptionalText('Search', 80) q?: string;
  @emptyIsMissing() @IsOptional() @IsIn(ORDER_STATUSES) status?: OrderStatus;
  @emptyIsMissing() @IsOptional() @IsIn(PRIORITIES) priority?: Priority;
  @upper() @IsOptional() @Matches(/^[A-Z]{3}$/) regionId?: string;
  @upper() @OptionalText('Product', 24) sku?: string;
  @OptionalText('Customer', 40) customerId?: string;
  @emptyIsMissing() @IsOptional() @IsDay('From date') from?: string;
  @emptyIsMissing() @IsOptional() @IsDay('To date') to?: string;
}
