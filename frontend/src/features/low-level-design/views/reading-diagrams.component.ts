import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodeViewComponent } from '../../../shared/components/code-view/code-view.component';
import { ClassDiagramComponent } from '../../../shared/components/diagrams/class-diagram.component';
import { FlowDiagramComponent } from '../../../shared/components/diagrams/flow-diagram.component';
import { SequenceDiagramComponent } from '../../../shared/components/diagrams/sequence-diagram.component';
import { InlineTextComponent } from '../../../shared/components/inline-text/inline-text.component';
import { CLASS_SAMPLE, RELATIONS, SEQUENCE_SAMPLE, STATE_SAMPLE } from '../content/basics';

/** Second view: three kinds of pictures, and the five lines between classes. */
@Component({
  selector: 'app-lld-reading-diagrams',
  standalone: true,
  imports: [RouterLink, ClassDiagramComponent, SequenceDiagramComponent, FlowDiagramComponent, CodeViewComponent, InlineTextComponent],
  styleUrls: ['../../../shared/styles/lesson.scss'],
  styles: [`
    .kinds { display: grid; gap: 1.6rem; }
    .kind { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 2fr); gap: 1.2rem; align-items: start; }
    .relation { margin-top: 1rem; grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr); }
    .say { margin: 0 0 0.8rem; font-size: 1.1rem; }
    @media (max-width: 760px) { .kind, .relation { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <section class="block">
      <h2>Three pictures, three questions</h2>
      <p class="lead">You do not need to know all of UML (the official drawing language with 14 kinds of diagrams). These three are enough for almost everything.</p>
      <div class="kinds">
        <div class="kind">
          <div><h3>Class diagram</h3><p><strong>Who exists, and who knows whom?</strong> It shows no time. Use it first.</p></div>
          <app-class-diagram [diagram]="classes" label="Example of a class diagram: a coffee bar" />
        </div>
        <div class="kind">
          <div><h3>Sequence diagram</h3><p><strong>What happens, in which order?</strong> Use it for one concrete case: "a guest orders a latte".</p></div>
          <app-sequence-diagram [data]="sequence" label="Example of a sequence diagram: ordering a latte" />
        </div>
        <div class="kind">
          <div><h3>State diagram</h3><p><strong>What can happen to one thing during its life?</strong> Use it for everything with a status: orders, payments, tickets.</p></div>
          <app-flow-diagram [data]="states" label="Example of a state diagram: the life of an order" />
        </div>
      </div>
    </section>

    <section class="block">
      <h2>The five lines between two classes</h2>
      <p class="lead">The stronger the line, the more a class is hurt when the other one changes. "Extends" is the strongest, "uses" the weakest. Choose the weakest line that does the job.</p>
      <div class="pick" role="group" aria-label="Kind of line">
        @for (r of relations; track r.kind) { <button type="button" [class.on]="relation === r" [attr.aria-pressed]="relation === r" (click)="relation = r">{{ r.name }}</button> }
      </div>
      <div class="two relation">
        <app-class-diagram [diagram]="relation.diagram" [notes]="false" [label]="relation.name" />
        <div>
          <p class="say"><app-inline [text]="relation.say" /></p>
          <p><app-inline [text]="relation.life" /></p>
          <div class="tip"><strong>Quick test</strong><p><app-inline [text]="relation.test" /></p></div>
        </div>
      </div>
      <div class="stack" style="margin-top: 1rem"><app-code [code]="relation.code" [title]="relation.name + ' in code'" /></div>
    </section>

    <a class="go" [routerLink]="[]" [queryParams]="{ view: 'parking-lot' }">Next: the first full example</a>
  `,
})
export class LldReadingDiagramsComponent {
  readonly classes = CLASS_SAMPLE;
  readonly sequence = SEQUENCE_SAMPLE;
  readonly states = STATE_SAMPLE;
  readonly relations = RELATIONS;
  relation = RELATIONS[0];
}
