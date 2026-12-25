import { Component } from '@angular/core';
import { LruCache } from '../examples/lru-cache';
import { CallsComponent, addCall } from './calls.component';

const PEOPLE = ['Ana', 'Ben', 'Cem', 'Dia', 'Eli', 'Fay', 'Gus', 'Hana'];

@Component({
  selector: 'app-lru-demo',
  standalone: true,
  imports: [CallsComponent],
  styleUrls: ['./demo.scss'],
  styles: [`
    .chain { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; min-height: 74px; padding: 10px; border: 1px solid var(--border-strong); border-radius: 8px; background: var(--bg-subtle); }
    .end { color: var(--text-secondary); font-size: 0.76rem; font-weight: 700; }
    .entry { display: grid; justify-items: center; min-width: 66px; padding: 8px 10px; border: 2px solid var(--brand); border-radius: 8px; background: var(--bg-surface); font-weight: 700; }
    .entry small { color: var(--text-secondary); font-weight: 500; font-size: 0.72rem; }
    .entry.empty { border: 2px dashed var(--border-strong); color: var(--text-muted); font-weight: 500; }
    .entry.next-out { border-color: #d97706; background: var(--warning-bg); color: var(--warning-text); }
    .entry.next-out small { color: inherit; }
    .link { color: var(--text-muted); }
    .score { display: flex; gap: 1.2rem; font-size: 0.9rem; }
    .score b { font-size: 1.15rem; }
  `],
  template: `
    <div class="demo">
      <div class="bar">
        <span class="small">Open a profile:</span>
        @for (p of people; track p) { <button type="button" (click)="open(p)">{{ p }}</button> }
      </div>
      <div class="chain" aria-label="Cache content, newest first">
        <span class="end">newest</span>
        @for (e of slots; track $index) {
          @if ($index) { <span class="link" aria-hidden="true">⇄</span> }
          @if (e) { <span class="entry" [class.next-out]="isFull && $last">{{ e }}<small>{{ isFull && $last ? 'next to go' : 'in memory' }}</small></span> }
          @else { <span class="entry empty">free</span> }
        }
        <span class="end">oldest</span>
      </div>
      <p class="said" [class.good]="hit" [class.bad]="evicted" aria-live="polite">{{ said }}</p>
      <div class="bar">
        <div class="score"><span><b>{{ hits }}</b> quick (from memory)</span><span><b>{{ misses }}</b> slow (from the database)</span></div>
        <span class="grow"></span>
        <label>Room for <select (change)="resize($any($event.target).value)">@for (n of [2, 3, 4, 5]; track n) { <option [value]="n" [selected]="n === capacity">{{ n }}</option> }</select></label>
      </div>
      <app-calls [lines]="calls" />
    </div>
  `,
})
export class LruDemoComponent {
  readonly people = PEOPLE;
  capacity = 4;
  hits = 0;
  misses = 0;
  hit = false;
  evicted = '';
  said = 'Open four profiles, then open the first one again, then a fifth one. Who leaves?';
  calls: string[] = [];
  private cache = this.build();

  get slots(): (string | null)[] {
    const names: (string | null)[] = this.cache.entries().map(([name]) => name);
    return [...names, ...Array<null>(this.capacity - names.length).fill(null)];
  }
  get isFull(): boolean { return this.cache.entries().length === this.capacity; }

  open(name: string): void {
    this.evicted = '';
    const found = this.cache.get(name);
    this.hit = found !== undefined;
    this.calls = addCall(this.calls, `cache.get('${name}') → ${found ? 'found' : 'undefined'}`);
    if (found) {
      this.hits++;
      this.said = `${name} was in memory. Reading made ${name} the newest again.`;
      return;
    }
    this.misses++;
    this.cache.set(name, `profile of ${name}`);
    this.calls = addCall(this.calls, `cache.set('${name}', profile)${this.evicted ? `   // onEvict('${this.evicted}')` : ''}`);
    this.said = this.evicted
      ? `${name} was loaded from the database. No room left, so ${this.evicted} had to go: not used for the longest time.`
      : `${name} was not in memory. Loaded from the database and kept.`;
  }

  resize(value: string): void {
    this.capacity = Number(value);
    this.cache = this.build();
    this.hits = this.misses = 0;
    this.evicted = '';
    this.hit = false;
    this.said = `A new, empty cache with room for ${value}.`;
  }

  private build(): LruCache<string, string> { return new LruCache(this.capacity, name => (this.evicted = name)); }
}
