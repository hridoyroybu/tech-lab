import { Column, Entity, PrimaryColumn, VersionColumn } from 'typeorm';
import { ConflictError } from '../../common/errors';

/** A warehouse. Its id starts with its region ("DHK-MAIN"), which tells us the shard. */
@Entity('storages')
export class Storage {
  @PrimaryColumn({ name: 'storage_id', type: 'text' }) storageId: string;
  @Column({ name: 'region_id', type: 'text' }) regionId: string;
  @Column({ type: 'text' }) name: string;
  @Column({ name: 'capacity_units', type: 'int' }) capacityUnits: number;
  @Column({ name: 'pick_priority', type: 'int' }) pickPriority: number;
  @VersionColumn() version: number;

  /** Rule: a storage can never hold more than its capacity. */
  assertFits(units: number): void {
    if (units > this.capacityUnits) {
      throw new ConflictError(`${this.storageId} would hold ${units} units but its capacity is ${this.capacityUnits}.`);
    }
  }
}
