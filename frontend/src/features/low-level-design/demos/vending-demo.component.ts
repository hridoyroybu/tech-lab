import { Component, EventEmitter, OnInit, Output } from '@angular/core';
import { CoinBox, Outcome, VendingMachine } from '../examples/vending-machine';
import { CallsComponent, addCall, euro } from './calls.component';

@Component({
  selector: 'app-vending-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    .machine { display: grid; grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr); gap: 1rem; }
    .shelf { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; }
    .product { display: grid; gap: 2px; justify-items: start; padding: 10px; text-align: left; }
    .product .pic { font-size: 1.7rem; line-height: 1.15; }
    .product small { color: var(--text-secondary); font-weight: 500; }
    .side { display: grid; gap: 10px; align-content: start; }
    .screen { padding: 12px; border-radius: 8px; background: #0f172a; color: #a7f3d0; font: 600 0.92rem/1.5 Consolas, Menlo, monospace; min-height: 4.8em; }
    .screen b { display: block; color: #fff; font-size: 1.25rem; }
    .coin { width: 48px; height: 48px; padding: 0; border-radius: 50%; border: 2px solid #b45309; background: #fbbf24; color: #451a03; font-size: 0.78rem; }
    .tray { min-height: 2.7rem; padding: 8px 12px; border: 2px dashed var(--border-strong); border-radius: 8px; font-size: 0.88rem; }
    @media (max-width: 640px) { .machine { grid-template-columns: 1fr; } }
  `],
  template: `
    <div class="demo">
      <div class="machine">
        <div class="shelf">
          @for (p of machine.products; track p.code) {
            <button type="button" class="product" (click)="choose(p.code)">
              <span class="pic">{{ pics[p.code] }}</span>
              <strong>{{ p.name }}</strong>
              <small>{{ p.code }} · {{ euro(p.cents) }} · {{ p.stock ? p.stock + ' left' : 'sold out' }}</small>
            </button>
          }
        </div>
        <div class="side">
          <div class="screen" aria-live="polite"><b>{{ euro(machine.paid) }}</b>{{ message }}</div>
          <div class="bar">
            @for (c of coins; track c) { <button type="button" class="coin" (click)="insert(c)" [attr.aria-label]="'Insert ' + euro(c)">{{ euro(c) }}</button> }
          </div>
          <div class="tray"><strong>Out:</strong> {{ tray || 'empty' }}</div>
          <div class="bar">
            <button type="button" (click)="cancel()">Cancel</button>
            <button type="button" [class.on]="broken" (click)="toggleBroken()">{{ broken ? 'Repair' : 'Switch off' }}</button>
          </div>
        </div>
      </div>
      <p class="small">The machine starts with only three 20-cent coins for change. Pay a juice with 2.00 twice and see what happens.</p>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class VendingDemoComponent implements OnInit {
  @Output() readonly state = new EventEmitter<string>();
  readonly euro = euro;
  readonly coins = [10, 20, 50, 100, 200];
  readonly pics: Record<string, string> = { A1: '💧', A2: '🧃', B1: '🍫', B2: '🥨' };
  readonly machine = new VendingMachine([
    { code: 'A1', name: 'Water', cents: 100, stock: 5 }, { code: 'A2', name: 'Juice', cents: 140, stock: 3 },
    { code: 'B1', name: 'Chocolate', cents: 120, stock: 1 }, { code: 'B2', name: 'Pretzel', cents: 180, stock: 2 },
  ], new CoinBox([20, 20, 20]));
  message = 'Please insert a coin';
  tray = '';
  calls: string[] = [];

  get broken(): boolean { return this.machine.stateName === 'out-of-service'; }

  ngOnInit(): void { this.state.emit(this.machine.stateName); }

  insert(coin: number): void { this.show(`machine.insert(${coin})`, () => this.machine.insert(coin)); }
  choose(code: string): void { this.show(`machine.choose('${code}')`, () => this.machine.choose(code)); }
  cancel(): void { this.show('machine.cancel()', () => this.machine.cancel()); }
  toggleBroken(): void { const off = !this.broken; this.show(`machine.setOutOfService(${off})`, () => this.machine.setOutOfService(off)); }

  private show(call: string, press: () => Outcome): void {
    const before = this.machine.stateName;
    const outcome = press();
    const after = this.machine.stateName;
    this.message = outcome.message;
    this.tray = [outcome.product && this.pics[outcome.product.code], ...(outcome.coins ?? []).map(euro)].filter(Boolean).join('  ');
    this.calls = addCall(this.calls, `${call}   // ${before === after ? `stays "${after}"` : `"${before}" → "${after}"`}`);
    this.state.emit(after);
  }
}
