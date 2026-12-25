import { Body, Controller, Delete, Get, HttpCode, Param, Post, Put, Query } from '@nestjs/common';
import { ChangesData } from '../common/admin.guard';
import { RequestContext } from '../common/request-context';
import { ShardRouter } from '../database/shard-router';
import { CreateProductDto, CustomerQuery, ProductQuery, SaveCustomerDto, UpdateProductDto } from './catalog.dto';
import { CustomerService } from './customer.service';
import { ProductService } from './product.service';

/** Who am I, and which regions exist. The page asks this first. */
@Controller('me')
export class MeController {
  constructor(private readonly router: ShardRouter) {}

  @Get()
  async me() {
    const user = RequestContext.current()?.user;
    return { email: user?.email ?? '', isAdmin: user?.isAdmin ?? false, regions: await this.router.all() };
  }
}

@Controller('products')
export class ProductController {
  constructor(private readonly products: ProductService) {}

  @Get() list(@Query() query: ProductQuery) { return this.products.listWithStock(query.archived); }
  @Post() @ChangesData() create(@Body() dto: CreateProductDto) { return this.products.create(dto); }
  @Put(':sku') @ChangesData() update(@Param('sku') sku: string, @Body() dto: UpdateProductDto) { return this.products.update(sku, dto); }
  @Delete(':sku') @ChangesData() @HttpCode(204) archive(@Param('sku') sku: string) { return this.products.archive(sku); }
  @Post(':sku/restore') @ChangesData() @HttpCode(200) restore(@Param('sku') sku: string) { return this.products.restore(sku); }
}

@Controller('customers')
export class CustomerController {
  constructor(private readonly customers: CustomerService) {}

  @Get() search(@Query() query: CustomerQuery) { return this.customers.search(query); }
  @Post() @ChangesData() create(@Body() dto: SaveCustomerDto) { return this.customers.create(dto); }
  @Put(':id') @ChangesData() update(@Param('id') id: string, @Body() dto: SaveCustomerDto) { return this.customers.update(id, dto); }
  @Delete(':id') @ChangesData() @HttpCode(204) remove(@Param('id') id: string) { return this.customers.remove(id); }
}
