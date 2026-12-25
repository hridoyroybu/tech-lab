import { Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { featureForUrl } from '../../core/config/app-mode';

/** Shown online (no backend) when someone opens a page that needs the backend. */
@Component({
  selector: 'app-local-only',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="lo-wrap">
      <div class="lo-card">
        <div class="lo-icon" aria-hidden="true">🔌</div>
        <h1 class="lo-title">This lab needs the backend</h1>
        <p class="lo-desc">
          @if (title) { <strong>{{ title }}</strong> talks to a real server, }
          @else { This page talks to a real server, }
          so it only runs on your own machine with the backend (Docker).
          The online version has the browser-only labs.
        </p>
        <a routerLink="/" class="lo-btn">← Browse the online labs</a>
      </div>
    </div>
  `,
  styles: [`
    .lo-wrap { display: flex; align-items: center; justify-content: center; min-height: 60vh; padding: 2rem; }
    .lo-card { text-align: center; max-width: 460px; }
    .lo-icon { font-size: 2.75rem; }
    .lo-title { font-size: 1.5rem; font-weight: 700; color: var(--text-heading); margin: 0.75rem 0; }
    .lo-desc { color: var(--text-secondary); font-size: 0.95rem; line-height: 1.6; margin: 0 0 1.75rem; }
    .lo-btn {
      display: inline-block; padding: 0.6rem 1.4rem; border-radius: 8px;
      background: var(--brand-dark); color: #fff; text-decoration: none; font-weight: 600; font-size: 0.9rem;
    }
    .lo-btn:hover { background: var(--brand); }
  `],
})
export class LocalOnlyComponent {
  private readonly page = inject(ActivatedRoute).snapshot.queryParamMap.get('page') ?? '';
  readonly title = featureForUrl(this.page)?.title ?? '';
}
