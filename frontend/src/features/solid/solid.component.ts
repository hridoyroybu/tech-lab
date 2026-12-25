import { Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CodeViewComponent } from '../../shared/components/code-view/code-view.component';
import { FlowDiagramComponent } from '../../shared/components/diagrams/flow-diagram.component';
import { InlineTextComponent } from '../../shared/components/inline-text/inline-text.component';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { ChangeSimulatorComponent } from './change-simulator.component';
import { SIMPLE } from './content/simple-principles';
import { SOLID } from './content/solid-principles';
import { INTERFACE_FLOW, SITUATIONS, TENSIONS } from './content/together';
import type { Principle, PrincipleId } from './content/types';
import { PrinciplesQuizComponent } from './quiz.component';

/**
 * Design principles: SOLID, and KISS / YAGNI / DRY that keep it in balance.
 * The open principle is in the address (?p=KISS), so other pages can link to it.
 */
@Component({
  selector: 'app-solid',
  standalone: true,
  imports: [
    RouterLink, PageHeaderComponent, PlainIntroComponent, InlineTextComponent, CodeViewComponent,
    FlowDiagramComponent, ChangeSimulatorComponent, PrinciplesQuizComponent,
  ],
  templateUrl: './solid.component.html',
  styleUrls: ['../../shared/styles/lesson.scss', './solid.component.scss'],
})
export class SolidComponent {
  readonly groups = [
    { name: 'SOLID', hint: 'how to cut code into parts', items: SOLID },
    { name: 'Keep it in balance', hint: 'how not to overdo it', items: SIMPLE },
  ];
  readonly all: Principle[] = [...SOLID, ...SIMPLE];
  readonly flow = INTERFACE_FLOW;
  readonly tensions = TENSIONS;
  readonly situations = SITUATIONS;

  view: 'principle' | 'together' | 'quiz' = 'principle';
  principle: Principle = this.all[0];

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    let first = true;
    inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      const p = params.get('p');
      this.view = p === 'together' || p === 'quiz' ? p : 'principle';
      this.principle = this.all.find(x => x.id === p) ?? this.all[0];
      if (!first) setTimeout(() => host.nativeElement.querySelector('.choose')?.scrollIntoView());
      first = false;
    });
  }

  get next(): Principle | null { return this.all[this.all.indexOf(this.principle) + 1] ?? null; }
  short(p: Principle): string { return p.id.length > 1 ? p.id : p.name; }
  nameOf(id: PrincipleId): string { return this.short(this.all.find(p => p.id === id) ?? this.all[0]); }
}
