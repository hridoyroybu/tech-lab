import { Component, effect } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { InventoryApi } from '../data/inventory.api';
import { Storage, StorageInput } from '../data/inventory.models';
import { InventoryState } from '../data/inventory.state';
import { format } from '../shared/format';
import { HelpComponent } from '../shared/help.component';

const blank = (): StorageInput => ({ regionId: 'DHK', code: '', name: '', capacityUnits: 1000, pickPriority: 1 });

@Component({
  selector: 'app-ih-storages',
  standalone: true,
  imports: [FormsModule, HelpComponent],
  styleUrls: ['../shared/ih.scss'],
  template: `
    <div [class.split]="state.isAdmin">
      @if (state.isAdmin) {
        <form class="panel" (ngSubmit)="save()">
          <h3>{{ editing ? 'Edit ' + editing.storageId : 'New storage' }}</h3>
          @if (!editing) {
            <div class="two">
              <label>Region <select name="regionId" [(ngModel)]="form.regionId">
                @for (r of state.me()?.regions ?? []; track r.regionId) { <option [value]="r.regionId">{{ r.name }}</option> }
              </select></label>
              <label>Code <input name="code" [(ngModel)]="form.code" placeholder="MAIN" maxlength="20" required></label>
            </div>
            <p class="muted">Its id becomes {{ form.regionId }}-{{ (form.code || 'MAIN').toUpperCase() }}, stored in shard {{ state.shardOf(form.regionId) }}.</p>
          }
          <label>Name <input name="name" [(ngModel)]="form.name" required></label>
          <div class="two">
            <label>Capacity (units) <input name="capacity" type="number" min="1" [(ngModel)]="form.capacityUnits" required></label>
            <label>Pick priority <input name="priority" type="number" min="1" max="999" [(ngModel)]="form.pickPriority" required></label>
          </div>
          <div class="actions">
            <button class="btn primary" type="submit" [disabled]="state.importing()">{{ editing ? 'Save' : 'Add storage' }}</button>
            @if (editing) { <button class="btn" type="button" (click)="reset()">Cancel</button> }
          </div>
        </form>
      }
      <div class="panel">
        <h3>Storages</h3>
        @if (missing.length) { <div class="warn">Shard {{ missing.join(', ') }} is not reachable; its storages are missing.</div> }
        <div class="table-wrap"><table data-testid="storages">
          <thead><tr><th>Storage</th><th>Name</th><th>Shard <app-ih-help key="shard" /></th><th class="r">Pick <app-ih-help key="pickPriority" /></th>
            <th class="r">Used / capacity <app-ih-help key="capacity" /></th><th class="r">Products</th><th></th></tr></thead>
          <tbody>
            @for (s of rows; track s.storageId) {
              <tr [class.open]="editing === s">
                <td><strong>{{ s.storageId }}</strong></td><td>{{ s.name }}</td>
                <td><span class="shard shard-{{ s.shardId }}">{{ s.shardId }}</span></td><td class="r">{{ s.pickPriority }}</td>
                <td class="r">{{ f.num(s.usedUnits) }} / {{ f.num(s.capacityUnits) }}
                  <span class="bar"><span [style.width.%]="100 * s.usedUnits / s.capacityUnits" [class.high]="s.usedUnits / s.capacityUnits >= 0.85"></span></span></td>
                <td class="r">{{ s.skuCount }}</td>
                <td>@if (state.isAdmin) {
                  <button class="link" type="button" (click)="edit(s)">Edit</button>
                  <button class="link danger" type="button" (click)="remove(s)">Delete</button> }</td>
              </tr>
            } @empty { <tr><td colspan="7" class="muted">No storages yet.</td></tr> }
          </tbody>
        </table></div>
      </div>
    </div>
  `,
})
export class StoragesPanelComponent {
  readonly f = format;
  rows: Storage[] = [];
  missing: number[] = [];
  form = blank();
  editing: Storage | null = null;

  constructor(private api: InventoryApi, public state: InventoryState) {
    effect(() => { state.version(); this.load(); }, { allowSignalWrites: true });
  }

  load(): void {
    this.api.storages().subscribe({ next: r => { this.rows = r.items; this.missing = r.unavailableShards; }, error: e => this.state.fail(e) });
  }
  edit(s: Storage): void {
    this.editing = s;
    this.form = { regionId: s.regionId, code: '', name: s.name, capacityUnits: s.capacityUnits, pickPriority: s.pickPriority };
  }
  reset(): void { this.editing = null; this.form = blank(); }

  save(): void {
    const done = () => { this.reset(); this.load(); };
    const { name, capacityUnits, pickPriority } = this.form;
    if (this.editing) {
      const { storageId, version } = this.editing;
      this.state.run(this.api.updateStorage(storageId, { name, capacityUnits, pickPriority, version }), `${storageId} was saved.`, done);
    } else {
      this.state.run(this.api.createStorage(this.form), r => `${r.storageId} was added to shard ${r.shardId}.`, done);
    }
  }
  remove(s: Storage): void {
    if (confirm(`Delete ${s.storageId}?`)) this.state.run(this.api.deleteStorage(s.storageId), `${s.storageId} was deleted.`, () => this.load());
  }
}
