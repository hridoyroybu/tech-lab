import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { addCall, CallsComponent } from '../low-level-design/demos/calls.component';
import type { PatternId } from './content/types';
import { Demo, DemoButton, DEMOS, Tile } from './demos';

/** Shows any demo from demos.ts: buttons, tiles and the calls that were made. */
@Component({
  selector: 'app-pattern-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['../low-level-design/demos/demo.scss'],
  styles: [`
    .tiles { display: flex; flex-wrap: wrap; gap: 0.6rem; min-height: 4rem; }
    .tiles div { flex: 1 1 10rem; max-width: 100%; padding: 0.6rem 0.8rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-subtle); }
    .tiles span { display: block; color: var(--text-secondary); font-size: 0.78rem; font-weight: 600; }
    .tiles strong { font-size: 0.94rem; overflow-wrap: anywhere; }
    .tiles .on { border-color: var(--brand); }
    .tiles .good { border-color: #059669; background: var(--success-bg); color: var(--success-text); }
    .tiles .bad { border-color: #dc2626; background: var(--error-bg); color: var(--error-text); }
    .tiles .good span, .tiles .bad span { color: inherit; }
    .empty { align-self: center; color: var(--text-secondary); }
  `],
  template: `
    <div class="demo">
      <p class="said">{{ demo.try }}</p>
      <div class="bar">
        @for (b of demo.buttons; track b.label) {
          <button type="button" [class.on]="b.on?.()" [class.main]="!b.on" [attr.aria-pressed]="b.on ? b.on() : null" [disabled]="b.off?.() ?? false" (click)="press(b)">{{ b.label }}</button>
        }
      </div>
      <div class="tiles" aria-live="polite">
        @for (t of tiles; track $index) { <div [class]="t.tone ?? ''"><span>{{ t.name }}</span><strong>{{ t.value }}</strong></div> } @empty { <p class="empty">Empty</p> }
      </div>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class PatternDemoComponent implements OnChanges {
  @Input({ required: true }) pattern!: PatternId;
  @Output() active = new EventEmitter<string>();
  demo!: Demo;
  tiles: Tile[] = [];
  calls: string[] = [];

  ngOnChanges(): void {
    this.demo = DEMOS[this.pattern](line => (this.calls = addCall(this.calls, line)));
    this.calls = [];
    this.tiles = this.demo.tiles();
  }

  press(button: DemoButton): void {
    button.run();
    this.tiles = this.demo.tiles();
    if (this.demo.active) this.active.emit(this.demo.active());
  }
}
