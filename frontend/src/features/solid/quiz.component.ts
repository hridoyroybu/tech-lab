import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { CodeViewComponent } from '../../shared/components/code-view/code-view.component';
import { InlineTextComponent } from '../../shared/components/inline-text/inline-text.component';
import { SIMPLE } from './content/simple-principles';
import { SOLID } from './content/solid-principles';
import { QUIZ } from './content/together';
import type { PrincipleId } from './content/types';

@Component({
  selector: 'app-principles-quiz',
  standalone: true,
  imports: [RouterLink, CodeViewComponent, InlineTextComponent],
  styleUrls: ['../../shared/styles/lesson.scss'],
  styles: [`
    .options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0.6rem; margin: 1rem 0; }
    .options button { padding: 0.7rem 1rem; border: 1px solid var(--border-strong); border-radius: var(--radius-sm); background: var(--bg-surface); color: var(--text-primary); font: inherit; font-weight: 600; text-align: left; cursor: pointer; }
    .options button:hover:not(:disabled) { border-color: var(--brand); }
    .options button:disabled { cursor: default; }
    .options .right { border-color: #059669; background: var(--success-bg); color: var(--success-text); }
    .options .wrong { border-color: #dc2626; background: var(--error-bg); color: var(--error-text); }
    .next { margin-top: 1rem; }
    .question { max-width: 760px; }
    @media (max-width: 600px) { .options { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <section class="block question">
      @if (index < questions.length) {
        <p class="soft">Question {{ index + 1 }} of {{ questions.length }} · {{ points }} right so far</p>
        <h2>{{ question.ask }}</h2>
        <app-code [code]="question.code" title="Look at this code" />
        <div class="options">
          @for (id of question.options; track id) {
            <button type="button" [disabled]="answer !== null" [class.right]="answer !== null && id === question.right" [class.wrong]="answer === id && id !== question.right" (click)="choose(id)">{{ names[id] }}</button>
          }
        </div>
        <div aria-live="polite">
          @if (answer) {
            <div [class]="answer === question.right ? 'ok' : 'warn'">
              <strong>{{ answer === question.right ? 'Right.' : 'Not quite. It is ' + names[question.right] + '.' }}</strong>
              <p><app-inline [text]="question.why" /></p>
            </div>
            <div class="next">
              <button type="button" class="go" (click)="next()">{{ index + 1 < questions.length ? 'Next question' : 'See the result' }}</button>
              <a class="go quiet" [routerLink]="[]" [queryParams]="{ p: question.right }">Read about {{ names[question.right] }}</a>
            </div>
          }
        </div>
      } @else {
        <h2>{{ points }} of {{ questions.length }}</h2>
        <p class="lead">{{ points === questions.length ? 'Perfect. Now find one of these in your own code.' : points > 4 ? 'Good. Read the ones you missed and try again tomorrow.' : 'These are hard to tell apart at first. Play with the change requests and come back.' }}</p>
        <button type="button" class="go" (click)="restart()">Try again</button>
      }
    </section>
  `,
})
export class PrinciplesQuizComponent {
  readonly questions = QUIZ;
  readonly names = Object.fromEntries([...SOLID, ...SIMPLE].map(p => [p.id, p.id.length > 1 ? p.id : p.name])) as Record<PrincipleId, string>;
  index = 0;
  points = 0;
  answer: PrincipleId | null = null;

  get question() { return QUIZ[this.index]; }

  choose(id: PrincipleId): void {
    this.answer = id;
    if (id === this.question.right) this.points++;
  }
  next(): void { this.index++; this.answer = null; }
  restart(): void { this.index = 0; this.points = 0; this.answer = null; }
}
