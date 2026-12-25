import { ELEVATOR } from './elevator';
import { INVENTORY_ORDER } from './inventory-order';
import { LRU_CACHE } from './lru-cache';
import { PARKING_LOT } from './parking-lot';
import { SEAT_BOOKING } from './seat-booking';
import { SPLIT_EXPENSES } from './split-expenses';
import type { LldExample } from './types';
import { VENDING_MACHINE } from './vending-machine';

/** In the order in which they should be read: each one adds one new idea. */
export const EXAMPLES: LldExample[] = [PARKING_LOT, VENDING_MACHINE, SPLIT_EXPENSES, LRU_CACHE, SEAT_BOOKING, ELEVATOR, INVENTORY_ORDER];
