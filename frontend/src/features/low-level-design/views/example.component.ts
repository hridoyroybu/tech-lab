import { ChangeDetectorRef, Component, ElementRef, Input, OnChanges, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodeViewComponent } from '../../../shared/components/code-view/code-view.component';
import { ClassDiagramComponent } from '../../../shared/components/diagrams/class-diagram.component';
import { FlowDiagramComponent } from '../../../shared/components/diagrams/flow-diagram.component';
import { SequenceDiagramComponent } from '../../../shared/components/diagrams/sequence-diagram.component';
import { InlineTextComponent } from '../../../shared/components/inline-text/inline-text.component';
import type { LldExample } from '../content/types';
import { ElevatorDemoComponent } from '../demos/elevator-demo.component';
import { LruDemoComponent } from '../demos/lru-demo.component';
import { ParkingDemoComponent } from '../demos/parking-demo.component';
import { SeatDemoComponent } from '../demos/seat-demo.component';
import { SplitDemoComponent } from '../demos/split-demo.component';
import { VendingDemoComponent } from '../demos/vending-demo.component';

interface Section { id: string; title: string }

/** One worked example, from the first question to "what if?". */
@Component({
  selector: 'app-lld-example',
  standalone: true,
  imports: [
    RouterLink, CodeViewComponent, ClassDiagramComponent, SequenceDiagramComponent, FlowDiagramComponent, InlineTextComponent,
    ParkingDemoComponent, VendingDemoComponent, LruDemoComponent, SeatDemoComponent, SplitDemoComponent, ElevatorDemoComponent,
  ],
  templateUrl: './example.component.html',
  styleUrls: ['../../../shared/styles/lesson.scss', './example.component.scss'],
})
export class LldExampleComponent implements OnChanges {
  @Input({ required: true }) example!: LldExample;
  @Input() next: LldExample | null = null;

  sections: Section[] = [];
  /** Where the live demo is right now; shown in the state diagram. */
  demoState: string | null = null;
  file = 0;

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly changes = inject(ChangeDetectorRef);

  ngOnChanges(): void {
    this.demoState = null;
    this.file = 0;
    const e = this.example;
    this.sections = [
      { id: 'ask', title: 'Ask first' },
      { id: 'classes', title: 'Find the classes' },
      { id: 'diagram', title: 'Class diagram' },
      { id: 'flow', title: 'What happens' },
      { id: 'demo', title: 'Try it' },
      ...(e.states ? [{ id: 'states', title: 'States' }] : []),
      { id: 'code', title: 'Code' },
      { id: 'why', title: 'Why like this?' },
      { id: 'whatif', title: 'What if …?' },
    ];
  }

  shortName(title: string): string { return title.split('/').pop() ?? title; }
  numberOf(id: string): number { return this.sections.findIndex(s => s.id === id) + 1; }

  jump(id: string): void {
    const target = this.host.nativeElement.querySelector<HTMLElement>(`#lld-${id}`);
    target?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    target?.querySelector('h2')?.focus({ preventScroll: true });
  }

  onState(state: string): void {
    this.demoState = state;
    this.changes.detectChanges(); // the demo reports its first state while the page is still being drawn
  }
}
