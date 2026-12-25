import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';
import { InlineTextComponent } from '../inline-text/inline-text.component';
import {
  ClassDiagram, ClassLayout, LINE_HEIGHT, PlacedBox, PlacedRelation, RelationKind, headerHeight, layoutClassDiagram,
} from './class-layout';

/** What a change does to a class. Used by the "what must I edit?" comparison. */
export type BoxMark = 'edit' | 'add' | 'safe';

const SENTENCE: Record<RelationKind, string> = {
  extends: 'is a',
  implements: 'keeps the promise of',
  owns: 'is made of',
  has: 'holds',
  uses: 'uses',
};
const MARK_TEXT: Record<BoxMark, string> = { edit: 'edit', add: 'new', safe: 'not touched' };

let nextId = 0;

/**
 * A class diagram drawn from data. Select a box (mouse, touch or keyboard) to
 * see what the class is for and to light up only its own relations.
 */
@Component({
  selector: 'app-class-diagram',
  standalone: true,
  imports: [InlineTextComponent],
  template: `
    <figure>
      <div class="scroll" tabindex="0" role="group" [attr.aria-label]="label">
        <svg [attr.viewBox]="'0 0 ' + layout.width + ' ' + layout.height" [style.width.px]="layout.width" [style.min-width.px]="minWidth">
          <defs>
            <marker [id]="uid + '-triangle'" viewBox="0 0 14 14" refX="13" refY="7" markerWidth="14" markerHeight="14" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
              <path d="M1 1 L13 7 L1 13 Z" class="hollow" />
            </marker>
            <marker [id]="uid + '-arrow'" viewBox="0 0 12 12" refX="11" refY="6" markerWidth="12" markerHeight="12" orient="auto-start-reverse" markerUnits="userSpaceOnUse">
              <path d="M2 1 L11 6 L2 11" class="open" />
            </marker>
            <marker [id]="uid + '-owns'" viewBox="0 0 18 10" refX="1" refY="5" markerWidth="18" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M1 5 L9 1 L17 5 L9 9 Z" class="filled" />
            </marker>
            <marker [id]="uid + '-has'" viewBox="0 0 18 10" refX="1" refY="5" markerWidth="18" markerHeight="10" orient="auto" markerUnits="userSpaceOnUse">
              <path d="M1 5 L9 1 L17 5 L9 9 Z" class="hollow" />
            </marker>
          </defs>

          @for (r of layout.relations; track $index) {
            <g class="relation" [class.dim]="selected && !touches(r)" [class.lit]="selected && touches(r)">
              <path [attr.d]="path(r)" [class.dashed]="r.kind === 'implements' || r.kind === 'uses'"
                    [attr.marker-start]="startMarker(r.kind)" [attr.marker-end]="endMarker(r.kind)" />
              @if (r.labelAt; as at) { <text [attr.x]="at.x" [attr.y]="at.y" [attr.text-anchor]="r.labelAnchor">{{ r.label }}</text> }
            </g>
          }

          @for (b of layout.boxes; track b.id) {
            <g [class]="boxClass(b)" tabindex="0" role="button" [attr.aria-pressed]="selected === b.id" [attr.aria-label]="describe(b)"
               (click)="select(b.id)" (keydown.enter)="select(b.id)" (keydown.space)="$event.preventDefault(); select(b.id)"
               [attr.transform]="'translate(' + b.x + ' ' + b.y + ')'">
              <rect class="body" [attr.width]="b.w" [attr.height]="b.h" rx="7" />
              <path class="head" [attr.d]="headPath(b)" />
              @if (b.kind && b.kind !== 'class') {
                <text class="stereotype" [attr.x]="b.w / 2" y="14" text-anchor="middle">{{ stereotype(b) }}</text>
              }
              <text class="name" [attr.x]="b.w / 2" [attr.y]="headerHeight(b) - 10" text-anchor="middle">{{ b.name ?? b.id }}</text>
              @for (f of b.fields ?? []; track $index) {
                <text class="member" x="12" [attr.y]="headerHeight(b) + 17 + $index * LINE">{{ f }}</text>
              }
              @if (b.fields?.length && b.methods?.length) {
                <line class="split" x1="0" [attr.x2]="b.w" [attr.y1]="methodsTop(b)" [attr.y2]="methodsTop(b)" />
              }
              @for (m of b.methods ?? []; track $index) {
                <text class="member" x="12" [attr.y]="methodsTop(b) + 17 + $index * LINE">{{ m }}</text>
              }
              @if (marks?.[b.id]; as mark) { @if (mark !== 'safe') {
                <g class="mark" [attr.transform]="'translate(' + (b.w + 6) + ' -13)'">
                  <rect [attr.x]="-markText(mark).length * 6.2 - 12" width="100%" height="18" rx="9" [attr.width]="markText(mark).length * 6.2 + 12" />
                  <text x="-6" y="13" text-anchor="end">{{ markText(mark) }}</text>
                </g>
              } }
            </g>
          }
        </svg>
      </div>

      @if (notes) {
        <figcaption aria-live="polite">
          @if (selectedBox; as b) {
            <strong>{{ b.name ?? b.id }}</strong>
            <app-inline [text]="b.note ?? ''" />
            @for (line of relationsOf(b.id); track line) { <span class="rel">{{ line }}</span> }
          } @else {
            <span class="hint">Select a box to see what it is for and what it is connected to.</span>
          }
        </figcaption>
      }
    </figure>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    figure { margin: 0; border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--bg-surface); overflow: hidden; }
    .scroll { overflow-x: auto; padding: 14px 8px; }
    .scroll:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
    svg { display: block; max-width: 100%; height: auto; margin: 0 auto; overflow: visible; }

    .relation path { fill: none; stroke: var(--text-muted); stroke-width: 1.4; }
    .relation path.dashed { stroke-dasharray: 5 4; }
    .relation text { fill: var(--text-secondary); font-size: 11px; font-weight: 600; paint-order: stroke; stroke: var(--bg-surface); stroke-width: 4px; }
    .relation.dim { opacity: 0.22; }
    .relation.lit path { stroke: var(--brand); stroke-width: 2; }
    .hollow { fill: var(--bg-surface); stroke: var(--text-muted); stroke-width: 1.3; }
    .filled { fill: var(--text-muted); stroke: var(--text-muted); }
    .open { fill: none; stroke: var(--text-muted); stroke-width: 1.5; }

    .box { cursor: pointer; outline: none; }
    .box .body { fill: var(--bg-surface); stroke: var(--border-strong); stroke-width: 1.4; }
    .box .head { fill: var(--bg-subtle); }
    .box .split { stroke: var(--border-strong); }
    .box .name { fill: var(--text-heading); font-size: 13px; font-weight: 700; }
    .box .stereotype { fill: var(--brand-text); font-size: 10px; }
    .box .member { fill: var(--text-primary); font: 12px Consolas, Menlo, 'Cascadia Code', monospace; white-space: pre; }
    .box.interface .head, .box.abstract .head { fill: var(--brand-light); }
    .box.interface .body, .box.abstract .body { stroke: var(--brand); }
    .box.outside .body { stroke-dasharray: 4 3; }
    .box:hover .body, .box:focus-visible .body, .box.selected .body { stroke: var(--brand); stroke-width: 2.4; }
    .box.dim { opacity: 0.4; }

    .mark text { font-size: 11px; font-weight: 700; }
    .mark-edit .body { stroke: #dc2626; stroke-width: 2.4; } .mark-edit .head { fill: var(--error-bg); }
    .mark-edit .mark rect { fill: #b91c1c; } .mark-edit .mark text { fill: #fff; }
    .mark-add .body { stroke: #059669; stroke-width: 2.4; stroke-dasharray: 6 4; } .mark-add .head { fill: var(--success-bg); }
    .mark-add .mark rect { fill: #047857; } .mark-add .mark text { fill: #fff; }
    .mark-safe { opacity: 0.62; }

    figcaption { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; min-height: 3.2em; padding: 10px 14px; border-top: 1px solid var(--border-strong);
                 background: var(--bg-subtle); color: var(--text-primary); font-size: 0.88rem; line-height: 1.5; }
    figcaption strong { color: var(--text-heading); }
    .rel { padding: 0 8px; border-radius: 999px; background: var(--brand-light); color: var(--brand-text); font-size: 0.78rem; line-height: 1.7; }
    .hint { color: var(--text-muted); }
  `],
})
export class ClassDiagramComponent implements OnChanges {
  @Input({ required: true }) diagram!: ClassDiagram;
  /** Read by screen readers. */
  @Input() label = 'Class diagram';
  @Input() marks: Record<string, BoxMark> | null = null;
  /** The explanation line under the diagram. */
  @Input() notes = true;
  @Output() readonly boxSelected = new EventEmitter<string | null>();

  readonly uid = `cd${nextId++}`;
  readonly LINE = LINE_HEIGHT;
  readonly headerHeight = headerHeight;
  layout: ClassLayout = { width: 0, height: 0, boxes: [], relations: [] };
  minWidth = 0;
  selected: string | null = null;

  ngOnChanges(): void {
    this.layout = layoutClassDiagram(this.diagram);
    // On a small screen scroll sideways instead of shrinking the text until it is unreadable.
    this.minWidth = Math.min(this.layout.width, Math.max(320, this.layout.width * 0.82));
    if (!this.layout.boxes.some(b => b.id === this.selected)) this.selected = null;
  }

  get selectedBox(): PlacedBox | undefined { return this.layout.boxes.find(b => b.id === this.selected); }

  select(id: string): void {
    this.selected = this.selected === id ? null : id;
    this.boxSelected.emit(this.selected);
  }

  touches(r: PlacedRelation): boolean { return r.from === this.selected || r.to === this.selected; }

  relationsOf(id: string): string[] {
    const name = (boxId: string) => { const b = this.layout.boxes.find(x => x.id === boxId); return b?.name ?? boxId; };
    return this.layout.relations.filter(r => r.from === id || r.to === id).map(r => `${name(r.from)} ${SENTENCE[r.kind]} ${name(r.to)}`);
  }

  boxClass(b: PlacedBox): string {
    const near = !this.selected || b.id === this.selected || this.layout.relations.some(r => this.touches(r) && (r.from === b.id || r.to === b.id));
    const mark = this.marks?.[b.id];
    return ['box', b.kind ?? 'class', mark ? `mark-${mark}` : '', this.selected === b.id ? 'selected' : '', near ? '' : 'dim'].join(' ');
  }

  describe(b: PlacedBox): string {
    const mark = this.marks?.[b.id];
    return `${b.kind ?? 'class'} ${b.name ?? b.id}${mark ? `, ${MARK_TEXT[mark]}` : ''}`;
  }

  markText(mark: BoxMark): string { return MARK_TEXT[mark]; }
  stereotype(b: PlacedBox): string { return b.kind === 'outside' ? '«ready-made»' : `«${b.kind}»`; }
  methodsTop(b: PlacedBox): number { return headerHeight(b) + (b.fields?.length ? b.fields.length * LINE_HEIGHT + 12 : 0); }
  path(r: PlacedRelation): string { return r.points.map((p, i) => `${i ? 'L' : 'M'}${p.x} ${p.y}`).join(' '); }

  headPath(b: PlacedBox): string {
    const h = headerHeight(b);
    return h >= b.h - 1
      ? `M7 1 H${b.w - 7} Q${b.w - 1} 1 ${b.w - 1} 7 V${h - 7} Q${b.w - 1} ${h - 1} ${b.w - 7} ${h - 1} H7 Q1 ${h - 1} 1 ${h - 7} V7 Q1 1 7 1 Z`
      : `M7 1 H${b.w - 7} Q${b.w - 1} 1 ${b.w - 1} 7 V${h} H1 V7 Q1 1 7 1 Z`;
  }

  startMarker(kind: RelationKind): string | null { return kind === 'owns' || kind === 'has' ? `url(#${this.uid}-${kind})` : null; }
  endMarker(kind: RelationKind): string | null {
    if (kind === 'extends' || kind === 'implements') return `url(#${this.uid}-triangle)`;
    return kind === 'uses' ? `url(#${this.uid}-arrow)` : null;
  }
}
