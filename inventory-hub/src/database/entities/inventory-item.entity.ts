import { Column, Entity, PrimaryColumn } from 'typeorm';
import { ConflictError } from '../../common/errors';

export const STOCK_MODES = ['receive', 'remove', 'count'] as const;
export type StockMode = (typeof STOCK_MODES)[number];

/**
 * How much of one product one storage has.
 *   onHand    = units physically there
 *   reserved  = units promised to orders that have not shipped yet
 *   available = onHand - reserved
 * The methods below are the only code that changes these numbers.
 */
@Entity('inventory')
export class InventoryItem {
  @PrimaryColumn({ name: 'storage_id', type: 'text' }) storageId: string;
  @PrimaryColumn({ type: 'text' }) sku: string;
  @Column({ name: 'on_hand', type: 'int', default: 0 }) onHand: number;
  @Column({ type: 'int', default: 0 }) reserved: number;

  get available(): number { return this.onHand - this.reserved; }

  reserve(units: number): void {
    if (units > this.available) {
      throw new ConflictError(`Only ${this.available} unit(s) of ${this.sku} are available at ${this.storageId}.`);
    }
    this.reserved += units;
  }

  release(units: number): void { this.reserved -= units; }

  ship(units: number): void {
    this.onHand -= units;
    this.reserved -= units;
  }

  /** Receive, remove or count stock. Returns how much onHand changed. */
  move(mode: StockMode, quantity: number): number {
    const before = this.onHand;
    const next = mode === 'receive' ? before + quantity : mode === 'remove' ? before - quantity : quantity;
    if (next < 0) {
      throw new ConflictError(`Only ${before} unit(s) of ${this.sku} at ${this.storageId}; cannot remove ${quantity}.`);
    }
    if (next < this.reserved) {
      throw new ConflictError(
        `${this.reserved} unit(s) of ${this.sku} at ${this.storageId} are reserved by orders. On-hand cannot go below ${this.reserved}.`);
    }
    this.onHand = next;
    return next - before;
  }
}
