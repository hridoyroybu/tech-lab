import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { InlineTextComponent } from '../../../shared/components/inline-text/inline-text.component';
import { CHECKLIST, EXERCISES, Exercise } from '../content/basics';

/** Last view: tasks to solve on paper, with hints that open one by one. */
@Component({
  selector: 'app-lld-practice',
  standalone: true,
  imports: [RouterLink, InlineTextComponent],
  styleUrls: ['../../../shared/styles/lesson.scss'],
  styles: [`
    .tasks { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 1rem; }
    .task { display: flex; flex-direction: column; gap: 0.6rem; }
    .task p { margin: 0; }
    .task ol { margin: 0; padding-left: 1.2rem; line-height: 1.55; }
    .task li + li { margin-top: 0.35rem; }
    .foot { display: flex; flex-wrap: wrap; align-items: center; gap: 0.8rem; margin-top: auto; }
    @media (max-width: 760px) { .tasks { grid-template-columns: minmax(0, 1fr); } }
  `],
  template: `
    <section class="block">
      <h2>Now you</h2>
      <p class="lead">Take paper and 45 minutes. Follow the six steps. Open a hint only when you are stuck for five minutes; being stuck is where you learn the most.</p>
      <div class="tasks">
        @for (e of exercises; track e.title) {
          <article class="tile task">
            <h3>{{ e.title }} <span class="badge-level">{{ e.level }}</span></h3>
            <p>{{ e.task }}</p>
            @if (shown(e)) {
              <ol>@for (h of e.hints.slice(0, shown(e)); track h) { <li><app-inline [text]="h" /></li> }</ol>
            }
            <div class="foot">
              @if (shown(e) < e.hints.length) {
                <button type="button" class="go quiet" (click)="more(e)">{{ shown(e) ? 'Next hint' : 'Give me a hint' }} ({{ shown(e) }}/{{ e.hints.length }})</button>
              }
              <span class="soft">Similar to <a [routerLink]="[]" [queryParams]="{ view: e.like.id }">{{ e.like.title }}</a></span>
            </div>
          </article>
        }
      </div>
    </section>
    <section class="block">
      <h2>Check your own design</h2>
      <ul class="plain">@for (c of checklist; track c) { <li>{{ c }}</li> }</ul>
    </section>
  `,
})
export class LldPracticeComponent {
  readonly exercises = EXERCISES;
  readonly checklist = CHECKLIST;
  private readonly opened = new Map<Exercise, number>();

  shown(e: Exercise): number { return this.opened.get(e) ?? 0; }
  more(e: Exercise): void { this.opened.set(e, this.shown(e) + 1); }
}
