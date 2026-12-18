import { Component, Input, OnChanges } from '@angular/core';
import { Token, highlight } from './highlight';

/**
 * A code block with colours, an optional title, marked lines and a copy button.
 * Long code starts folded. Usage: <app-code [code]="text" title="spot.ts" tone="good" [marks]="[3, 4]" />
 */
@Component({
  selector: 'app-code',
  standalone: true,
  template: `
    <div class="frame" [class.bad]="tone === 'bad'" [class.good]="tone === 'good'">
      <div class="bar">
        <span class="title">{{ title }}</span>
        <button type="button" (click)="copy()">{{ copied ? 'Copied' : 'Copy' }}</button>
      </div>
      <pre tabindex="0"><code>@for (line of shown; track $index) {<span class="line" [class.marked]="marked.has($index + 1)">@for (t of line; track $index) {<span [class]="t.kind">{{ t.text }}</span>}{{ '\\n' }}</span>}</code></pre>
      @if (lines.length > foldAt + 8) {
        <button type="button" class="more" (click)="open = !open">{{ open ? 'Show less' : 'Show all ' + lines.length + ' lines' }}</button>
      }
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .frame { border-radius: var(--radius-md); border: 1px solid #334155; background: #0f172a; overflow: hidden; }
    .frame.bad { border-left: 5px solid #f87171; }
    .frame.good { border-left: 5px solid #34d399; }
    .bar { display: flex; justify-content: space-between; align-items: center; gap: 10px; padding: 6px 8px 6px 14px; background: #1e293b; }
    .title { color: #cbd5e1; font-size: 0.8rem; font-weight: 600; overflow-wrap: anywhere; }
    .frame.bad .title { color: #fecaca; } .frame.good .title { color: #a7f3d0; }
    .bar button, .more { border: 1px solid #475569; border-radius: 5px; background: transparent; color: #cbd5e1; font: 600 0.75rem inherit; font-family: inherit; padding: 3px 10px; cursor: pointer; }
    .bar button:hover, .more:hover { background: #334155; color: #fff; }
    .more { display: block; width: 100%; border: 0; border-top: 1px solid #334155; border-radius: 0; padding: 9px; }
    pre { margin: 0; padding: 12px 0; overflow-x: auto; background: none; }
    pre:focus-visible { outline: 2px solid #818cf8; outline-offset: -2px; }
    code { display: block; min-width: max-content; background: none; color: #e2e8f0; font: 12.5px/1.62 Consolas, Menlo, 'Cascadia Code', monospace; }
    .line { display: block; padding: 0 14px; white-space: pre; }
    .marked { background: rgba(250, 204, 21, 0.15); box-shadow: inset 3px 0 #facc15; }
    .comment { color: #94a3b8; font-style: italic; }
    .string { color: #a7f3d0; }
    .keyword { color: #c4b5fd; }
    .type { color: #7dd3fc; }
    .number { color: #fdba74; }
    .call { color: #fde68a; }
    .plain { color: #e2e8f0; }
  `],
})
export class CodeViewComponent implements OnChanges {
  @Input({ required: true }) code = '';
  @Input() title = 'TypeScript';
  @Input() tone: 'bad' | 'good' | 'plain' = 'plain';
  /** Line numbers (from 1) to highlight. */
  @Input() marks: readonly number[] = [];
  @Input() foldAt = 48;

  lines: Token[][] = [];
  marked = new Set<number>();
  open = false;
  copied = false;

  ngOnChanges(): void {
    this.lines = highlight(this.code.trimEnd());
    this.marked = new Set(this.marks);
    this.open = false;
  }

  get shown(): Token[][] { return this.open || this.lines.length <= this.foldAt + 8 ? this.lines : this.lines.slice(0, this.foldAt); }

  async copy(): Promise<void> {
    try {
      await navigator.clipboard.writeText(this.code);
      this.copied = true;
      setTimeout(() => (this.copied = false), 1500);
    } catch {
      /* the browser refused: the reader can still select the text */
    }
  }
}
