import { InventoryItem } from './inventory-item.entity';
import { OrderSaga, Reservation, SagaParticipant, Shipment, StockMovement } from './fulfilment.entities';
import { Order, OrderLine } from './order.entity';
import { CustomerTotalsView, DailyActivityView, FillRateView, OrderPipelineView, ProductDemandView } from './report.views';
import { Storage } from './storage.entity';

export * from './catalog.entities';
export * from './fulfilment.entities';
export * from './inventory-item.entity';
export * from './order.entity';
export * from './report.views';
export * from './storage.entity';

/** Every shard has exactly the same tables; only the rows differ. */
export const SHARD_ENTITIES = [
  Storage, InventoryItem, Order, OrderLine, Reservation, Shipment, StockMovement, OrderSaga, SagaParticipant,
  OrderPipelineView, FillRateView, DailyActivityView, ProductDemandView, CustomerTotalsView,
];
