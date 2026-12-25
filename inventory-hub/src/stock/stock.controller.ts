import { Body, Controller, Get, HttpCode, Post, Query } from '@nestjs/common';
import { ChangesData } from '../common/admin.guard';
import { MoveStockDto, StockQuery } from './stock.dto';
import { StockService } from './stock.service';

@Controller('stock')
export class StockController {
  constructor(private readonly stock: StockService) {}

  @Get() list(@Query() query: StockQuery) { return this.stock.list(query); }
  @Get('movements') movements() { return this.stock.recentMovements(); }
  @Post('moves') @HttpCode(200) @ChangesData() move(@Body() dto: MoveStockDto) { return this.stock.move(dto); }
}
