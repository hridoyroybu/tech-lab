import { Component, Input, OnChanges } from '@angular/core';
import type { ClassDiagram } from '../../shared/components/diagrams/class-layout';
import { BoxMark, ClassDiagramComponent } from '../../shared/components/diagrams/class-diagram.component';
import { InlineTextComponent } from '../../shared/components/inline-text/inline-text.component';
import type { Change, Effect, Principle } from './content/types';

interface Side { title: string; good: boolean; diagram: ClassDiagram; marks: Record<string, BoxMark> | null; score: string; says: string }

/** The diagram after a change: the old boxes plus the new ones. */
export function applyEffect(diagram: ClassDiagram, effect: Effect | null): ClassDiagram {
  if (!effect?.add?.length) return diagram;
  const rows = diagram.rows.map(row => [...row]);
  for (const { row, box } of effect.add) (rows[row] ??= []).push(box);
  return { rows, relations: [...diagram.relations, ...effect.add.flatMap(a => a.relations)] };
}

/**
 * "Press a wish and see what you must edit." The same wish on two versions of
 * the code: without and with the principle.
 */
@Component({
  selector: 'app-change-simulator',
  standalone: true,
  imports: [ClassDiagramComponent, InlineTextComponent],
  styleUrls: ['../../shared/styles/lesson.scss'],
  styles: [`
    .sides { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; margin-top: 1rem; align-items: start; }
    .side h4 { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: 0.3rem 1rem; margin: 0 0 0.5rem; }
    .score { font-size: 0.88rem; font-weight: 700; color: var(--text-secondary); }
    .says { min-height: 3rem; margin: 0.6rem 0 0; font-size: 0.94rem; }
    .lesson { margin-top: 1rem; }
    @media (max-width: 860px) { .sides { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <div class="pick" role="group" aria-label="Change requests">
      @for (c of principle.simulator.changes; track c.wish) {
        <button type="button" [class.on]="change === c" [attr.aria-pressed]="change === c" (click)="choose(c)">{{ c.wish }}</button>
      }
    </div>
    <div class="sides">
      @for (s of sides; track s.title) {
        <div class="side">
          <h4>{{ s.title }} <span class="score" aria-live="polite">{{ s.score }}</span></h4>
          <app-class-diagram [diagram]="s.diagram" [marks]="s.marks" [notes]="!change" [label]="s.title" />
          @if (s.says) { <p class="says"><app-inline [text]="s.says" /></p> }
        </div>
      }
    </div>
    @if (change) { <div class="tip lesson" aria-live="polite"><app-inline [text]="change.lesson" /></div> }
  `,
})
export class ChangeSimulatorComponent implements OnChanges {
  @Input({ required: true }) principle!: Principle;
  change: Change | null = null;
  sides: Side[] = [];

  ngOnChanges(): void {
    this.change = null;
    this.draw();
  }

  choose(change: Change): void {
    this.change = this.change === change ? null : change;
    this.draw();
  }

  private draw(): void {
    const { before, after } = this.principle.simulator;
    const name = this.principle.letter.length === 1 && this.principle.id.length === 1 ? this.principle.name : this.principle.id;
    this.sides = [
      this.side(`Without ${name}`, false, before, this.change?.before ?? null),
      this.side(`With ${name}`, true, after, this.change?.after ?? null),
    ];
  }

  private side(title: string, good: boolean, base: ClassDiagram, effect: Effect | null): Side {
    const diagram = applyEffect(base, effect);
    if (!effect) return { title, good, diagram, marks: null, score: '', says: '' };
    const added = new Set(effect.add?.map(a => a.box.id));
    const marks = Object.fromEntries(diagram.rows.flat().map(b => [b.id, added.has(b.id) ? 'add' : effect.edit.includes(b.id) ? 'edit' : 'safe'] as const));
    return { title, good, diagram, marks, score: `Edit ${effect.edit.length} · add ${added.size}`, says: effect.says };
  }
}
