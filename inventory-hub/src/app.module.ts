import { MiddlewareConsumer, Module, NestModule } from '@nestjs/common';
import { APP_FILTER, APP_GUARD, APP_PIPE } from '@nestjs/core';
import { CacheService } from './cache/cache.service';
import { RedisService } from './cache/redis.service';
import { CustomerController, MeController, ProductController } from './catalog/catalog.controller';
import { CustomerService } from './catalog/customer.service';
import { ProductService } from './catalog/product.service';
import { ErrorFilter } from './common/error.filter';
import { GatewayGuard } from './common/gateway.guard';
import { RequestContextMiddleware } from './common/request-context.middleware';
import { createValidationPipe } from './common/validation';
import { AppConfig } from './config/app-config';
import { DashboardController } from './dashboard/dashboard.controller';
import { DashboardService } from './dashboard/dashboard.service';
import { InsightWriter } from './dashboard/insight-writer';
import { ShortageCalculator } from './dashboard/shortage-calculator';
import { StockHealth } from './dashboard/stock-health';
import { DatabaseService } from './database/database.service';
import { Migrator } from './database/migrator';
import { ShardRouter } from './database/shard-router';
import { ConsistencyChecker } from './monitoring/consistency-checker';
import { HeartbeatService } from './monitoring/heartbeat.service';
import { IndexLab } from './monitoring/index-lab';
import { HealthController, MonitoringController } from './monitoring/monitoring.controller';
import { RequestTrail } from './monitoring/request-trail';
import { ShardInspector } from './monitoring/shard-inspector';
import { OrderController } from './orders/order.controller';
import { OrderSearch } from './orders/order-search';
import { OrderService } from './orders/order.service';
import { OrderWorkflow } from './orders/order-workflow';
import { SagaParticipants } from './orders/saga-participant.service';
import { SagaRunner } from './orders/saga-runner';
import { SampleImporter } from './samples/sample-importer';
import { SampleController } from './samples/sample.controller';
import { SampleService } from './samples/sample.service';
import { ShipmentController } from './shipments/shipment.controller';
import { ShipmentService } from './shipments/shipment.service';
import { AllocationPlanner } from './stock/allocation-planner';
import { StockController } from './stock/stock.controller';
import { StockKeeper } from './stock/stock-keeper';
import { StockService } from './stock/stock.service';
import { StorageController } from './storages/storage.controller';
import { StorageService } from './storages/storage.service';
import { WorkerService } from './worker/worker.service';

/** Nest reads this list, creates one object of each class and passes them to each other's constructors. */
@Module({
  controllers: [
    MeController, ProductController, CustomerController, StorageController, StockController,
    OrderController, ShipmentController, DashboardController, SampleController, MonitoringController, HealthController,
  ],
  providers: [
    { provide: AppConfig, useFactory: () => new AppConfig() },
    // For every request: check the gateway signature, check the input, shape the errors.
    { provide: APP_GUARD, useClass: GatewayGuard },
    { provide: APP_PIPE, useFactory: createValidationPipe },
    { provide: APP_FILTER, useClass: ErrorFilter },

    DatabaseService, ShardRouter, Migrator, RedisService, CacheService,
    ProductService, CustomerService, StorageService,
    AllocationPlanner, StockKeeper, StockService,
    OrderService, OrderSearch, OrderWorkflow, SagaRunner, SagaParticipants, ShipmentService,
    DashboardService, ShortageCalculator, StockHealth, InsightWriter,
    SampleService, SampleImporter, WorkerService,
    RequestTrail, HeartbeatService, ShardInspector, ConsistencyChecker, IndexLab,
  ],
})
export class AppModule implements NestModule {
  configure(consumer: MiddlewareConsumer): void {
    consumer.apply(RequestContextMiddleware).forRoutes('{*path}');
    // Looking at the monitoring page itself should not fill the list.
    consumer.apply(RequestTrail).exclude('health/{*path}', 'monitoring', 'monitoring/{*path}', 'samples/latest', 'me').forRoutes('{*path}');
  }
}
