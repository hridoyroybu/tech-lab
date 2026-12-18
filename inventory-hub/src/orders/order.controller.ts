import { Body, Controller, Delete, Get, Headers, HttpCode, Param, Post, Put, Query, Res } from '@nestjs/common';
import type { Response } from 'express';
import { ChangesData } from '../common/admin.guard';
import { CreateOrderDto, OrderQuery, UpdateOrderDto } from './order.dto';
import { OrderSearch } from './order-search';
import { OrderService } from './order.service';
import { OrderWorkflow } from './order-workflow';

@Controller('orders')
export class OrderController {
  constructor(
    private readonly orders: OrderService,
    private readonly searcher: OrderSearch,
    private readonly workflow: OrderWorkflow,
  ) {}

  @Get() search(@Query() query: OrderQuery) { return this.searcher.search(query); }
  @Get(':id') get(@Param('id') id: string) { return this.orders.get(id); }

  @Post() @ChangesData()
  async create(@Body() dto: CreateOrderDto, @Headers('idempotency-key') key: string | undefined, @Res({ passthrough: true }) res: Response) {
    const { order, created } = await this.orders.create(dto, key);
    res.status(created ? 201 : 200);
    return order;
  }

  @Put(':id') @ChangesData() update(@Param('id') id: string, @Body() dto: UpdateOrderDto) { return this.orders.update(id, dto); }
  @Delete(':id') @ChangesData() @HttpCode(204) remove(@Param('id') id: string) { return this.orders.remove(id); }

  @Post(':id/allocate') @ChangesData() @HttpCode(200) allocate(@Param('id') id: string) { return this.workflow.allocate(id); }
  @Post(':id/ship') @ChangesData() @HttpCode(200) ship(@Param('id') id: string) { return this.workflow.ship(id); }
  @Post(':id/release') @ChangesData() @HttpCode(200) release(@Param('id') id: string) { return this.workflow.release(id); }
  @Post(':id/cancel') @ChangesData() @HttpCode(200) cancel(@Param('id') id: string) { return this.workflow.cancel(id); }
}
