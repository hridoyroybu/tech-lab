import { Transform } from 'class-transformer';
import { IsInt, IsOptional, Matches } from 'class-validator';
import { Code, Text, WholeNumber } from '../common/validation';

export class UpdateStorageDto {
  @Text('Name') name: string;
  @WholeNumber('Capacity', 1, 10_000_000) capacityUnits: number;
  @WholeNumber('Pick priority', 1, 999) pickPriority: number;
  @IsOptional() @IsInt() version?: number;
}

export class CreateStorageDto extends UpdateStorageDto {
  @Transform(({ value }) => (typeof value === 'string' ? value.trim().toUpperCase() : value))
  @Matches(/^[A-Z]{3}$/, { message: 'Choose a region.' })
  regionId: string;
  /** Short code; the region is put in front: DHK + MAIN = DHK-MAIN. */
  @Code('Storage code') code: string;
}
