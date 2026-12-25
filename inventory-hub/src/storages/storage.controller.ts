import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put } from '@nestjs/common';
import { ChangesData } from '../common/admin.guard';
import { CreateStorageDto, UpdateStorageDto } from './storage.dto';
import { StorageService } from './storage.service';

@Controller('storages')
export class StorageController {
  constructor(private readonly storages: StorageService) {}

  @Get() list() { return this.storages.list(); }
  @Post() @ChangesData() create(@Body() dto: CreateStorageDto) { return this.storages.create(dto); }
  @Put(':id') @ChangesData() update(@Param('id') id: string, @Body() dto: UpdateStorageDto) { return this.storages.update(id, dto); }
  @Delete(':id') @ChangesData() @HttpCode(204) remove(@Param('id') id: string) { return this.storages.remove(id); }
}
