import { NgTemplateOutlet } from '@angular/common';
import { Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CodeViewComponent } from '../../shared/components/code-view/code-view.component';
import { ClassDiagramComponent } from '../../shared/components/diagrams/class-diagram.component';
import { FlowDiagramComponent } from '../../shared/components/diagrams/flow-diagram.component';
import { SequenceDiagramComponent } from '../../shared/components/diagrams/sequence-diagram.component';
import { InlineTextComponent } from '../../shared/components/inline-text/inline-text.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { BEHAVIORAL } from './content/behavioral';
import { CREATIONAL } from './content/creational';
import { PATTERN_CODE } from './content/pattern-code.generated';
import { STRUCTURAL } from './content/structural';
import { COMPARISONS, FINDER } from './content/together';
import { linesWith } from './content/lines';
import type { Pattern, PatternId } from './content/types';
import { PatternDemoComponent } from './pattern-demo.component';

/**
 * The 12 patterns. The start view helps to find the right one by its problem;
 * ?p=observer opens one pattern, so other pages can link to it.
 */
@Component({
  selector: 'app-design-patterns',
  standalone: true,
  imports: [
    NgTemplateOutlet, RouterLink, PageHeaderComponent, PlainIntroComponent, InlineTextComponent, CodeViewComponent,
    ClassDiagramComponent, SequenceDiagramComponent, FlowDiagramComponent, PatternDemoComponent,
  ],
  templateUrl: './design-patterns.component.html',
  styleUrls: ['../../shared/styles/lesson.scss', './design-patterns.component.scss'],
})
export class DesignPatternsComponent {
  readonly groups = [
    { name: 'Creational', hint: 'how objects are made', items: CREATIONAL },
    { name: 'Structural', hint: 'how objects fit together', items: STRUCTURAL },
    { name: 'Behavioral', hint: 'how objects work together', items: BEHAVIORAL },
  ];
  readonly all: Pattern[] = this.groups.flatMap(g => g.items);
  readonly finder = FINDER;
  readonly comparisons = COMPARISONS;
  readonly code = PATTERN_CODE;

  /** null = the start view. */
  pattern: Pattern | null = null;
  activeState = '';
  /** Line numbers to highlight in the example. */
  marked: number[] = [];

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    let first = true;
    inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.pattern = this.all.find(p => p.id === params.get('p')) ?? null;
      this.activeState = this.pattern?.states?.nodes.find(n => n.kind === 'state')?.id ?? '';
      this.marked = this.pattern ? linesWith(PATTERN_CODE[this.pattern.id], this.pattern.marks) : [];
      if (!first) setTimeout(() => host.nativeElement.querySelector('.choose')?.scrollIntoView());
      first = false;
    });
  }

  get next(): Pattern | null { return this.pattern ? this.all[this.all.indexOf(this.pattern) + 1] ?? null : null; }
  named(id: PatternId): Pattern { return this.all.find(p => p.id === id) ?? this.all[0]; }
  /** The comparison tables in which this pattern appears. */
  comparedWith(id: PatternId) { return this.comparisons.filter(c => c.rows.some(r => r.id === id)); }
}
