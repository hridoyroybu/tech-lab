import { Controller, Get, HttpCode, Param, Post, Query } from '@nestjs/common';
import { ChangesData } from '../common/admin.guard';
import { ShipmentQuery, ShipmentService } from './shipment.service';

@Controller('shipments')
export class ShipmentController {
  constructor(private readonly shipments: ShipmentService) {}

  @Get() search(@Query() query: ShipmentQuery) { return this.shipments.search(query); }
  @Post(':id/pack') @ChangesData() @HttpCode(200) pack(@Param('id') id: string) { return this.shipments.pack(id); }
}
