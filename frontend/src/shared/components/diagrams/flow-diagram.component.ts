import { Component, EventEmitter, Input, OnChanges, Output } from '@angular/core';

export interface FlowNode {
  id: string;
  /** Use "\n" for a second line. */
  label: string;
  /** Position on a grid; halves are fine. */
  col: number;
  row: number;
  kind?: 'step' | 'state' | 'choice' | 'start' | 'end' | 'good' | 'bad';
}

export interface FlowEdge {
  from: string;
  to: string;
  label?: string;
  /** Bends the line sideways (pixels). Needed when two arrows connect the same boxes. */
  bend?: number;
}

export interface FlowData {
  nodes: FlowNode[];
  edges: FlowEdge[];
  colWidth?: number;
  rowHeight?: number;
}

interface DrawnNode extends FlowNode { x: number; y: number; w: number; h: number; lines: string[] }
interface DrawnEdge extends FlowEdge { d: string; lx: number; ly: number; anchor: string }
interface Point { x: number; y: number }

let nextId = 0;

/**
 * Boxes and arrows: used for work flows ("what happens next?") and for state
 * diagrams ("which status can follow which?"). `active` lights up one box, so a
 * live demo can show where it is right now.
 */
@Component({
  selector: 'app-flow-diagram',
  standalone: true,
  template: `
    <div class="scroll" [class.framed]="framed" tabindex="0" role="group" [attr.aria-label]="label">
      <svg [attr.viewBox]="left + ' ' + top + ' ' + width + ' ' + height" [style.width.px]="width" [style.min-width.px]="minWidth">
        <defs>
          <marker [id]="uid" viewBox="0 0 12 12" refX="10" refY="6" markerWidth="11" markerHeight="11" orient="auto" markerUnits="userSpaceOnUse">
            <path d="M1 1 L11 6 L1 11 Z" class="tip" />
          </marker>
        </defs>
        @for (e of edges; track $index) {
          <g class="edge" [class.from-active]="active && e.from === active">
            <path [attr.d]="e.d" [attr.marker-end]="'url(#' + uid + ')'" />
            @if (e.label) { <text [attr.x]="e.lx" [attr.y]="e.ly" [attr.text-anchor]="e.anchor">{{ e.label }}</text> }
          </g>
        }
        @for (n of nodes; track n.id) {
          <g [class]="'node ' + (n.kind ?? 'step')" [class.active]="n.id === active" [class.clickable]="clickable"
             [attr.tabindex]="clickable ? 0 : null" [attr.role]="clickable ? 'button' : null" [attr.aria-label]="clickable ? n.lines.join(' ') : null"
             [attr.aria-pressed]="clickable ? n.id === active : null"
             (click)="pick(n.id)" (keydown.enter)="pick(n.id)" (keydown.space)="$event.preventDefault(); pick(n.id)">
            @switch (n.kind) {
              @case ('start') { <circle [attr.cx]="n.x" [attr.cy]="n.y" r="8" /> }
              @case ('choice') { <path [attr.d]="diamond(n)" /> }
              @default { <rect [attr.x]="n.x - n.w / 2" [attr.y]="n.y - n.h / 2" [attr.width]="n.w" [attr.height]="n.h" [attr.rx]="n.kind && n.kind !== 'step' ? n.h / 2 : 7" /> }
            }
            @if (n.kind !== 'start') {
              @for (line of n.lines; track $index) {
                <text [attr.x]="n.x" [attr.y]="n.y + 4 + ($index - (n.lines.length - 1) / 2) * 16" text-anchor="middle">{{ line }}</text>
              }
            }
          </g>
        }
      </svg>
    </div>
  `,
  styles: [`
    :host { display: block; min-width: 0; }
    .scroll { overflow-x: auto; padding: 8px; }
    .framed { border: 1px solid var(--border-strong); border-radius: var(--radius-md); background: var(--bg-surface); }
    .scroll:focus-visible { outline: 2px solid var(--brand); outline-offset: -2px; }
    svg { display: block; max-width: 100%; height: auto; margin: 0 auto; }
    .edge path { fill: none; stroke: var(--text-muted); stroke-width: 1.5; }
    .edge text { fill: var(--text-secondary); font-size: 11.5px; font-weight: 600; paint-order: stroke; stroke: var(--bg-surface); stroke-width: 5px; }
    .edge.from-active path { stroke: var(--brand); stroke-width: 2.2; }
    .edge.from-active text { fill: var(--brand-text); }
    .tip { fill: var(--text-muted); }
    .node rect, .node path, .node circle { fill: var(--bg-subtle); stroke: var(--border-strong); stroke-width: 1.5; }
    .node text { fill: var(--text-heading); font-size: 12.5px; font-weight: 650; pointer-events: none; }
    .node.start circle { fill: var(--text-heading); stroke: none; }
    .node.choice path { fill: var(--warning-bg); stroke: #d97706; } .node.choice text { fill: var(--warning-text); }
    .node.good rect, .node.end rect { fill: var(--success-bg); stroke: #059669; } .node.good text, .node.end text { fill: var(--success-text); }
    .node.bad rect { fill: var(--error-bg); stroke: #dc2626; } .node.bad text { fill: var(--error-text); }
    .node.active rect, .node.active path { fill: #4f46e5; stroke: #4f46e5; } .node.active text { fill: #fff; }
    .clickable { cursor: pointer; outline: none; }
    .clickable:hover rect, .clickable:focus-visible rect { stroke: var(--brand); stroke-width: 2.5; }
  `],
})
export class FlowDiagramComponent implements OnChanges {
  @Input({ required: true }) data!: FlowData;
  @Input() label = 'Flow diagram';
  @Input() active: string | null = null;
  @Input() clickable = false;
  @Input() framed = true;
  @Output() readonly picked = new EventEmitter<string>();

  readonly uid = `fd${nextId++}`;
  nodes: DrawnNode[] = [];
  edges: DrawnEdge[] = [];
  left = 0;
  top = 0;
  width = 0;
  height = 0;
  minWidth = 0;
  private drawn: FlowData | null = null;

  ngOnChanges(): void {
    if (this.drawn === this.data) return; // only `active` changed
    this.drawn = this.data;
    const colWidth = this.data.colWidth ?? 170;
    const rowHeight = this.data.rowHeight ?? 92;
    this.nodes = this.data.nodes.map(n => {
      const lines = n.label.split('\n');
      const longest = Math.max(...lines.map(l => l.length));
      const choice = n.kind === 'choice';
      const size = n.kind === 'start' ? { w: 16, h: 16 } : { w: Math.max(84, longest * 7.3 + (choice ? 70 : 28)), h: lines.length * 16 + (choice ? 40 : 22) };
      return { ...n, lines, ...size, x: n.col * colWidth, y: n.row * rowHeight };
    });
    this.edges = this.data.edges.map(e => this.draw(e));

    const pad = 12;
    const boxes = this.nodes.map(n => [n.x - n.w / 2, n.x + n.w / 2, n.y - n.h / 2, n.y + n.h / 2]);
    for (const e of this.edges) {
      const half = (e.label?.length ?? 0) * 3.5;
      const start = e.anchor === 'start' ? 0 : half;
      boxes.push([e.lx - start, e.lx + (e.anchor === 'start' ? half * 2 : half), e.ly - 12, e.ly + 4]);
    }
    this.left = Math.min(...boxes.map(b => b[0])) - pad;
    this.top = Math.min(...boxes.map(b => b[2])) - pad;
    this.width = Math.max(...boxes.map(b => b[1])) + pad - this.left;
    this.height = Math.max(...boxes.map(b => b[3])) + pad - this.top;
    this.minWidth = Math.min(this.width, Math.max(300, this.width * 0.8));
  }

  pick(id: string): void { if (this.clickable) this.picked.emit(id); }

  diamond(n: DrawnNode): string {
    return `M${n.x} ${n.y - n.h / 2} L${n.x + n.w / 2} ${n.y} L${n.x} ${n.y + n.h / 2} L${n.x - n.w / 2} ${n.y} Z`;
  }

  private draw(edge: FlowEdge): DrawnEdge {
    const find = (id: string): DrawnNode => {
      const node = this.nodes.find(n => n.id === id);
      if (!node) throw new Error(`Flow diagram: no box with id "${id}"`);
      return node;
    };
    const a = find(edge.from);
    const b = find(edge.to);
    if (a === b) {
      const y = a.y - a.h / 2;
      return { ...edge, d: `M${a.x - 16} ${y} C${a.x - 34} ${y - 40} ${a.x + 34} ${y - 40} ${a.x + 16} ${y - 1}`, lx: a.x, ly: y - 36, anchor: 'middle' };
    }
    const length = Math.hypot(b.x - a.x, b.y - a.y);
    const bend = edge.bend ?? 0;
    const control = { x: (a.x + b.x) / 2 - ((b.y - a.y) / length) * bend * 2, y: (a.y + b.y) / 2 + ((b.x - a.x) / length) * bend * 2 };
    const from = this.borderPoint(a, control);
    const to = this.borderPoint(b, control);
    const label = { x: from.x / 4 + control.x / 2 + to.x / 4, y: from.y / 4 + control.y / 2 + to.y / 4 };
    const vertical = Math.abs(b.y - a.y) > Math.abs(b.x - a.x) * 1.4;
    return {
      ...edge, d: `M${from.x} ${from.y} Q${control.x} ${control.y} ${to.x} ${to.y}`,
      lx: label.x + (vertical ? 8 : 0), ly: label.y + (vertical ? 4 : -7), anchor: vertical ? 'start' : 'middle',
    };
  }

  /** Where the straight line from the middle of the box to `target` leaves the box. */
  private borderPoint(n: DrawnNode, target: Point): Point {
    const dx = target.x - n.x;
    const dy = target.y - n.y;
    const scale = n.kind === 'choice'
      ? 1 / (Math.abs(dx) / (n.w / 2) + Math.abs(dy) / (n.h / 2))
      : Math.min(n.w / 2 / (Math.abs(dx) || 1e-6), n.h / 2 / (Math.abs(dy) || 1e-6));
    const room = 1 + 2 / Math.hypot(dx * scale, dy * scale);
    return { x: n.x + dx * scale * room, y: n.y + dy * scale * room };
  }
}
