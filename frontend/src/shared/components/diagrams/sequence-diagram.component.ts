import { Component, Input, OnChanges, OnDestroy } from '@angular/core';
import { InlineTextComponent } from '../inline-text/inline-text.component';

export interface SequenceStep {
  from: string;
  to: string;
  text: string;
  /** An answer going back: drawn dashed. */
  kind?: 'call' | 'answer';
  /** Plain-words explanation shown while this step is active. */
  explain?: string;
}

/** A box around some steps, e.g. "if the card is declined". Steps are counted from 1. */
export interface SequenceFrame { label: string; first: number; last: number }

export interface SequenceData {
  actors: { id: string; name: string; person?: boolean }[];
  steps: SequenceStep[];
  frames?: SequenceFrame[];
}

interface DrawnStep extends SequenceStep { y: number; x1: number; x2: number; textX: number; self: boolean }

const TOP = 58;
const STEP = 46;
const CHAR = 6.5;
const PLAY_MS = 1800;

let nextId = 0;

/**
 * "Who calls whom, in which order." Time runs from top to bottom.
 * The reader can step through it; each step has a plain explanation.
 */
@Component({
  selector: 'app-sequence-diagram',
  standalone: true,
  imports: [InlineTextComponent],
  template: `
    <figure>
      <div class="controls">
        <button type="button" (click)="go(current - 1)" [disabled]="current <= 0" aria-label="Previous step">Back</button>
        <button type="button" class="main" (click)="go(current + 1)" [disabled]="current >= steps.length">{{ current ? 'Next step' : 'Walk through it' }}</button>
        <button type="button" (click)="togglePlay()">{{ timer ? 'Pause' : 'Play' }}</button>
        <button type="button" (click)="go(0)" [disabled]="!current">Show all</button>
        <span class="count">{{ current ? 'Step ' + current + ' of ' + steps.length : steps.length + ' steps' }}</span>
      </div>

      <p class="explain" aria-live="polite">
        @if (current) {
          <strong>{{ current }}.</strong> <app-inline [text]="steps[current - 1].explain ?? steps[current - 1].text" />
        } @else {
          <span class="hint">Time runs from top to bottom. Solid arrow = a call, dashed arrow = the answer.</span>
        }
      </p>

      <div class="scroll" tabindex="0" role="group" [attr.aria-label]="label">
        <svg [attr.viewBox]="'0 0 ' + width + ' ' + height" [style.width.px]="width" [style.min-width.px]="minWidth">
          <defs>
            <marker [id]="uid" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M1 1 L11 6 L1 11 Z" class="tip" />
            </marker>
          </defs>

          @for (f of drawnFrames; track f.label) {
            <g class="frame"><rect [attr.x]="f.x" [attr.y]="f.y" [attr.width]="f.w" [attr.height]="f.h" rx="6" /><text [attr.x]="f.x + 10" [attr.y]="f.y + 15">{{ f.label }}</text></g>
          }
          @for (a of actors; track a.id) {
            <g [class.busy]="isBusy(a.id)" class="actor">
              <line [attr.x1]="a.x" [attr.x2]="a.x" y1="40" [attr.y2]="height - 8" />
              <rect [attr.x]="a.x - a.w / 2" y="8" [attr.width]="a.w" height="32" [attr.rx]="a.person ? 16 : 6" />
              <text [attr.x]="a.x" y="28" text-anchor="middle">{{ a.name }}</text>
            </g>
          }
          @for (s of steps; track $index) {
            <g class="step" [class.answer]="s.kind === 'answer'" [class.active]="current === $index + 1" [class.later]="current && $index + 1 > current"
               tabindex="0" role="button" [attr.aria-label]="'Step ' + ($index + 1) + ': ' + s.text" (click)="go($index + 1)" (keydown.enter)="go($index + 1)">
              <rect class="hit" x="0" [attr.y]="s.y - 26" [attr.width]="width" height="38" />
              @if (s.self) {
                <path [attr.d]="'M' + s.x1 + ' ' + (s.y - 8) + ' h30 v16 h-28'" [attr.marker-end]="'url(#' + uid + ')'" />
                <text [attr.x]="s.x1 + 38" [attr.y]="s.y + 4">{{ s.text }}</text>
              } @else {
                <line [attr.x1]="s.x1" [attr.x2]="s.x2" [attr.y1]="s.y" [attr.y2]="s.y" [attr.marker-end]="'url(#' + uid + ')'" />
                <text [attr.x]="s.textX" [attr.y]="s.y - 8" text-anchor="middle">{{ s.text }}</text>
              }
            </g>
          }
        </svg>
      </div>
    </figure>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    figure { margin: 0; border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--bg-surface); overflow: hidden; }
    .controls { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; padding: 10px 14px 0; }
    .controls button { padding: 6px 12px; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-surface); color: var(--text-primary); font: 600 0.82rem inherit; font-family: inherit; cursor: pointer; }
    .controls button:hover:not(:disabled) { border-color: var(--brand); }
    .controls button:disabled { opacity: 0.45; cursor: default; }
    .controls .main { border-color: #4f46e5; background: #4f46e5; color: #fff; }
    .count { color: var(--text-muted); font-size: 0.8rem; }
    .explain { min-height: 3.1em; margin: 0; padding: 10px 14px; border-bottom: 1px solid var(--border-strong); color: var(--text-primary); font-size: 0.92rem; line-height: 1.55; }
    .hint { color: var(--text-muted); }
    .scroll { overflow-x: auto; padding: 8px; }
    .scroll:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
    svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
    text { fill: var(--text-primary); font-size: 12px; }
    .actor line { stroke: var(--border-strong); stroke-width: 1.4; stroke-dasharray: 4 4; }
    .actor rect { fill: var(--bg-subtle); stroke: var(--border-strong); stroke-width: 1.4; }
    .actor text { fill: var(--text-heading); font-weight: 700; }
    .actor.busy rect { fill: var(--brand-light); stroke: var(--brand); stroke-width: 2; }
    .actor.busy line { stroke: var(--brand); }
    .step { cursor: pointer; outline: none; }
    .step .hit { fill: transparent; }
    .step:hover .hit, .step:focus-visible .hit { fill: var(--bg-subtle); }
    .step line, .step > path { fill: none; stroke: var(--text-secondary); stroke-width: 1.5; }
    .step text { paint-order: stroke; stroke: var(--bg-surface); stroke-width: 4px; }
    .step.answer line { stroke-dasharray: 5 4; }
    .step.active line, .step.active > path { stroke: var(--brand); stroke-width: 2.4; }
    .step.active text { fill: var(--text-heading); font-weight: 700; }
    .step.active .hit { fill: var(--brand-light); opacity: 0.55; }
    .step.active text { stroke: none; }
    .step.later { opacity: 0.18; }
    .tip { fill: var(--text-secondary); }
    .frame rect { fill: none; stroke: var(--brand); stroke-dasharray: 3 3; }
    .frame text { fill: var(--brand-text); font-size: 11px; font-weight: 700; }
    @media (prefers-reduced-motion: no-preference) { .step, .actor rect { transition: opacity 0.2s, fill 0.2s; } }
  `],
})
export class SequenceDiagramComponent implements OnChanges, OnDestroy {
  @Input({ required: true }) data!: SequenceData;
  @Input() label = 'Sequence diagram';

  readonly uid = `sd${nextId++}`;
  actors: { id: string; name: string; person?: boolean; x: number; w: number }[] = [];
  steps: DrawnStep[] = [];
  drawnFrames: { label: string; x: number; y: number; w: number; h: number }[] = [];
  width = 0;
  height = 0;
  minWidth = 0;
  /** 0 = show everything, otherwise the step being explained (from 1). */
  current = 0;
  timer: ReturnType<typeof setInterval> | null = null;

  ngOnChanges(): void {
    this.stop();
    this.current = 0;
    const { actors, steps, frames = [] } = this.data;
    const column = new Map(actors.map((a, i) => [a.id, i]));
    const at = (id: string): number => {
      const i = column.get(id);
      if (i === undefined) throw new Error(`Sequence diagram: no actor with id "${id}"`);
      return i;
    };
    const widths = actors.map(a => Math.max(84, a.name.length * 7.4 + 24));

    // Every pair of actors must be far enough apart for the text between them.
    const xs = [widths[0] / 2 + 12];
    for (let i = 1; i < actors.length; i++) {
      let x = xs[i - 1] + (widths[i - 1] + widths[i]) / 2 + 22;
      for (const s of steps) {
        const [a, b] = [at(s.from), at(s.to)].sort((p, q) => p - q);
        if (a !== b && b === i) x = Math.max(x, xs[a] + s.text.length * CHAR + 30);
        if (a === b && a === i - 1) x = Math.max(x, xs[a] + s.text.length * CHAR + 56);
      }
      xs.push(x);
    }
    this.actors = actors.map((a, i) => ({ ...a, x: xs[i], w: widths[i] }));

    const extra = (index: number) => frames.filter(f => f.first - 1 <= index).length * 16;
    this.steps = steps.map((s, i) => {
      const x1 = xs[at(s.from)];
      const x2 = xs[at(s.to)];
      const gap = x1 < x2 ? 2 : -2;
      return { ...s, y: TOP + 22 + i * STEP + extra(i), x1: x1 + (x1 === x2 ? 0 : gap), x2: x2 - gap, textX: (x1 + x2) / 2, self: x1 === x2 };
    });

    const last = actors.length - 1;
    const selfRoom = Math.max(0, ...steps.filter(s => s.from === s.to && at(s.from) === last).map(s => s.text.length * CHAR + 50));
    this.width = xs[last] + Math.max(widths[last] / 2 + 12, selfRoom);
    this.height = this.steps[this.steps.length - 1].y + 34;
    this.minWidth = Math.min(this.width, Math.max(320, this.width * 0.8));
    this.drawnFrames = frames.map(f => {
      const top = this.steps[f.first - 1].y - 42;
      return { label: f.label, x: 4, w: this.width - 8, y: top, h: this.steps[f.last - 1].y + 16 - top };
    });
  }

  ngOnDestroy(): void { this.stop(); }

  go(step: number): void {
    this.stop();
    this.current = Math.max(0, Math.min(this.steps.length, step));
  }

  togglePlay(): void {
    if (this.timer) return this.stop();
    if (this.current >= this.steps.length) this.current = 0;
    this.current++;
    this.timer = setInterval(() => {
      if (this.current >= this.steps.length) this.stop();
      else this.current++;
    }, PLAY_MS);
  }

  isBusy(actor: string): boolean {
    const s = this.steps[this.current - 1];
    return !!s && (s.from === actor || s.to === actor);
  }

  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }
}
