import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { FlowDiagramComponent } from '../../../shared/components/diagrams/flow-diagram.component';
import { InlineTextComponent } from '../../../shared/components/inline-text/inline-text.component';
import { CHECKLIST, LEVELS, METHOD, METHOD_FLOW, WORD_TEXT, Word } from '../content/basics';

const KIND_NAME: Record<NonNullable<Word['kind']>, string> = {
  class: 'a class', interface: 'an interface', data: 'simple data', method: 'a method', nothing: 'nothing',
};

/** First view: what low level design is, and a method that works for every task. */
@Component({
  selector: 'app-lld-start',
  standalone: true,
  imports: [RouterLink, FlowDiagramComponent, InlineTextComponent],
  styleUrls: ['../../../shared/styles/lesson.scss'],
  styles: [`
    .step { margin-top: 1rem; }
    .step dl { display: grid; grid-template-columns: 6.5rem minmax(0, 1fr); gap: 0.6rem 1rem; margin: 0.6rem 0 0; line-height: 1.55; }
    .step dt { color: var(--text-secondary); font-weight: 650; font-size: 0.88rem; } .step dd { margin: 0; }
    .text { font-size: 1.12rem; line-height: 2.15; }
    .word { padding: 2px 7px; border: 0; border-bottom: 2px dashed var(--brand); border-radius: 4px 4px 0 0; background: var(--brand-light); color: var(--brand-text); font: inherit; font-weight: 650; cursor: pointer; }
    .word.seen { border-bottom-style: solid; }
    .word.now { outline: 2px solid var(--brand); }
    .answer { min-height: 5.4rem; }
    .checks { columns: 2; gap: 2rem; } .checks li { break-inside: avoid; }
    @media (max-width: 760px) { .checks { columns: 1; } .step dl { grid-template-columns: 1fr; gap: 0.1rem; } .step dd { margin-bottom: 0.6rem; } }
  `],
  template: `
    <section class="block">
      <h2>What is low level design?</h2>
      <p class="lead">High level design decides which <strong>systems</strong> you need. Low level design opens one of these boxes and decides which <strong>classes</strong> are inside, what each one knows, and who talks to whom.</p>
      <table class="grid-table">
        <thead><tr><th></th><th>High level (HLD)</th><th>Low level (LLD)</th></tr></thead>
        <tbody>
          @for (l of levels; track l.question) {
            <tr><td>{{ l.question }}</td><td data-label="High level"><app-inline [text]="l.high" /></td><td data-label="Low level"><app-inline [text]="l.low" /></td></tr>
          }
        </tbody>
      </table>
    </section>

    <section class="block">
      <h2>Six steps that work for every task</h2>
      <p class="lead">The times fit a 45-minute interview. At work, the same steps take days, but the order stays. Select a step.</p>
      <app-flow-diagram [data]="flow" [active]="step.id" [clickable]="true" (picked)="choose($event)" label="The six steps of low level design" />
      <div class="tile step" aria-live="polite">
        <h3>{{ step.title }} <span class="soft">about {{ step.minutes }} minutes</span></h3>
        <dl>
          <dt>Do this</dt><dd><app-inline [text]="step.doThis" /></dd>
          <dt>Example</dt><dd><app-inline [text]="step.example" /></dd>
          <dt>Trap</dt><dd><app-inline [text]="step.trap" /></dd>
        </dl>
      </div>
    </section>

    <section class="block">
      <h2>Try step 3: find the classes</h2>
      <p class="lead">Before you select a word, decide: a class, an interface, a method, only data, or nothing at all?</p>
      <div class="tile">
        <p class="text">@for (w of words; track $index) {@if (w.kind) {<button type="button" class="word" [class.seen]="seen.has(w)" [class.now]="word === w" (click)="open(w)">{{ w.text }}</button>} @else {<span>{{ w.text }}</span>}}</p>
        <div class="tip answer" aria-live="polite">
          @if (word; as w) {
            <strong>"{{ w.text }}" becomes {{ kindName(w) }}: <app-inline [text]="'\`' + w.becomes + '\`'" /></strong>
            <p><app-inline [text]="w.why ?? ''" /></p>
          } @else {
            <strong>Select an underlined word.</strong>
          }
          <p class="count">{{ seen.size }} of {{ total }} words opened</p>
        </div>
      </div>
    </section>

    <section class="block">
      <h2>Is my design good?</h2>
      <ul class="plain checks">@for (c of checklist; track c) { <li>{{ c }}</li> }</ul>
      <a class="go" [routerLink]="[]" [queryParams]="{ view: 'diagrams' }">Next: read the diagrams</a>
      <a class="go quiet" [routerLink]="[]" [queryParams]="{ view: 'parking-lot' }">Go to the first example</a>
    </section>
  `,
})
export class LldStartComponent {
  readonly levels = LEVELS;
  readonly flow = METHOD_FLOW;
  readonly words = WORD_TEXT;
  readonly checklist = CHECKLIST;
  readonly total = WORD_TEXT.filter(w => w.kind).length;
  readonly seen = new Set<Word>();
  step = METHOD[0];
  word: Word | null = null;

  choose(id: string): void { this.step = METHOD.find(s => s.id === id) ?? this.step; }
  open(word: Word): void { this.word = word; this.seen.add(word); }
  kindName(word: Word): string { return word.kind ? KIND_NAME[word.kind] : ''; }
}
