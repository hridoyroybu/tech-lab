import { Body, Controller, Get, HttpCode, Post } from '@nestjs/common';
import { AdminOnly } from '../common/admin.guard';
import { ImportSampleDto, SampleService } from './sample.service';

@Controller('samples')
export class SampleController {
  constructor(private readonly samples: SampleService) {}

  @Get('latest') async latest() { return { job: await this.samples.latest() }; }
  @Post() @HttpCode(202) @AdminOnly() load(@Body() dto: ImportSampleDto) { return this.samples.request(dto.orders); }
}
