import { Component, ElementRef, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { EXAMPLES } from './content';
import type { LldExample } from './content/types';
import { LldExampleComponent } from './views/example.component';
import { LldPracticeComponent } from './views/practice.component';
import { LldReadingDiagramsComponent } from './views/reading-diagrams.component';
import { LldStartComponent } from './views/start.component';

/**
 * Low level design: a method, how to read the diagrams, seven worked examples
 * and tasks. The open part is in the address (?view=parking-lot), so refresh,
 * the back button and links from other pages work.
 */
@Component({
  selector: 'app-low-level-design',
  standalone: true,
  imports: [RouterLink, PageHeaderComponent, PlainIntroComponent, LldStartComponent, LldReadingDiagramsComponent, LldExampleComponent, LldPracticeComponent],
  styleUrls: ['../../shared/styles/lesson.scss'],
  styles: [`
    .list { display: grid; grid-template-columns: repeat(auto-fill, minmax(15.5rem, 1fr)); gap: 1rem; }
    .list a { display: flex; flex-direction: column; gap: 0.4rem; color: var(--text-primary); text-decoration: none; }
    .list a:hover { border-color: var(--brand); }
    .list .icon { font-size: 1.9rem; line-height: 1; }
    .list h3 { margin: 0.2rem 0 0; }
    .list p { margin: 0; color: var(--text-secondary); font-size: 0.9rem; line-height: 1.5; }
    .list .badge-level { align-self: flex-start; margin-top: auto; }
    .switch { margin-bottom: 1.4rem; }
    .switch a { padding: 0.4rem 0.8rem; border: 1px solid var(--border-strong); border-radius: 999px; background: var(--bg-surface); color: var(--text-primary); font-size: 0.85rem; font-weight: 600; text-decoration: none; }
    .switch a:hover { border-color: var(--brand); }
    .switch a.on { border-color: #4f46e5; background: #4f46e5; color: #fff; }
  `],
  template: `
    <div class="lesson-page">
      <app-page-header [breadcrumbs]="['Architecture', 'Low Level Design']" title="🧱 Low Level Design">
        <p>From a short problem text to classes you are not afraid to change. Seven full examples with diagrams, and live demos that run the code you read.</p>
      </app-page-header>
      <app-plain-intro topic="low-level-design" />

      <nav class="tabs" aria-label="Low level design">
        <a [routerLink]="[]" [queryParams]="{ view: null }" [class.on]="view === 'start'">The method</a>
        <a [routerLink]="[]" [queryParams]="{ view: 'diagrams' }" [class.on]="view === 'diagrams'">Read the diagrams</a>
        <a [routerLink]="[]" [queryParams]="{ view: 'examples' }" [class.on]="view === 'examples' || example">Worked examples ({{ examples.length }})</a>
        <a [routerLink]="[]" [queryParams]="{ view: 'practice' }" [class.on]="view === 'practice'">Practice</a>
      </nav>

      @if (example; as e) {
        <div class="pick switch">
          @for (o of examples; track o.id) { <a [routerLink]="[]" [queryParams]="{ view: o.id }" [class.on]="o === e" [attr.aria-current]="o === e ? 'page' : null">{{ o.icon }} {{ o.title }}</a> }
        </div>
        @for (one of [e]; track one.id) { <app-lld-example [example]="one" [next]="nextAfter(one)" /> }
      } @else {
        @switch (view) {
          @case ('diagrams') { <app-lld-reading-diagrams /> }
          @case ('practice') { <app-lld-practice /> }
          @case ('examples') {
            <h2>Seven worked examples</h2>
            <p class="lead">Read them in this order. Each one adds a new idea.</p>
            <div class="list">
              @for (e of examples; track e.id) {
                <a class="tile" [routerLink]="[]" [queryParams]="{ view: e.id }">
                  <span class="icon" aria-hidden="true">{{ e.icon }}</span>
                  <h3>{{ $index + 1 }}. {{ e.title }}</h3>
                  <p>{{ e.trains }}</p>
                  <span class="badge-level">{{ e.level }}</span>
                </a>
              }
            </div>
          }
          @default { <app-lld-start /> }
        }
      }
    </div>
  `,
})
export class LowLevelDesignComponent {
  readonly examples = EXAMPLES;
  view = 'start';
  example: LldExample | null = null;

  constructor() {
    const host = inject<ElementRef<HTMLElement>>(ElementRef);
    let first = true;
    inject(ActivatedRoute).queryParamMap.pipe(takeUntilDestroyed()).subscribe(params => {
      this.view = params.get('view') ?? 'start';
      this.example = EXAMPLES.find(e => e.id === this.view) ?? null;
      // After choosing another part, start reading at its top.
      if (!first) setTimeout(() => host.nativeElement.querySelector('.tabs')?.scrollIntoView());
      first = false;
    });
  }

  nextAfter(example: LldExample): LldExample | null { return EXAMPLES[EXAMPLES.indexOf(example) + 1] ?? null; }
}
