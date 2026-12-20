import { Component, inject } from '@angular/core';
import { MessagePopupsService } from './message-popups.service';

/** Draws incoming messages as popups in the top-right corner. */
@Component({
  selector: 'app-message-popups',
  standalone: true,
  template: `
    <div class="mp-stack" aria-live="polite">
      @for (p of svc.popups(); track p.id) {
        <div class="mp-popup" role="alert">
          <span class="mp-icon" aria-hidden="true">🔔</span>
          <div class="mp-text">
            <strong class="mp-title">{{ p.title }}</strong>
            @if (p.body) { <p class="mp-body">{{ p.body }}</p> }
          </div>
          <button type="button" class="mp-close" aria-label="Close message"
                  (click)="svc.dismiss(p.id)">×</button>
        </div>
      }
    </div>
  `,
  styles: [`
    .mp-stack {
      position: fixed; top: 72px; right: 20px; z-index: 1000;
      display: flex; flex-direction: column; gap: 10px;
      width: min(360px, calc(100vw - 40px));
      max-height: calc(100vh - 92px); overflow-y: auto;  /* many messages scroll */
    }
    .mp-popup {
      flex-shrink: 0;
      display: flex; align-items: flex-start; gap: 10px;
      padding: 12px 12px 12px 14px;
      background: var(--bg-surface); color: var(--text-primary);
      border: 1px solid var(--border-strong);
      border-left: 4px solid var(--brand);
      border-radius: var(--radius-md);
      box-shadow: 0 10px 25px rgba(15, 23, 42, 0.18);
      animation: mp-in 180ms ease-out;
    }
    .mp-icon { font-size: 18px; line-height: 1.4; }
    .mp-text { flex: 1; min-width: 0; }
    .mp-title { display: block; color: var(--text-heading); font-size: 14px; }
    .mp-body {
      margin: 4px 0 0; font-size: 13px; color: var(--text-secondary);
      overflow-wrap: anywhere;
    }
    .mp-close {
      border: 0; background: transparent; cursor: pointer;
      font-size: 20px; line-height: 1; padding: 2px 6px;
      color: var(--text-muted); border-radius: var(--radius-sm);
    }
    .mp-close:hover, .mp-close:focus-visible { background: var(--bg-subtle); color: var(--text-primary); }
    @keyframes mp-in { from { opacity: 0; transform: translateY(-6px); } to { opacity: 1; transform: none; } }
    @media (prefers-reduced-motion: reduce) { .mp-popup { animation: none; } }
  `],
})
export class MessagePopupsComponent {
  readonly svc = inject(MessagePopupsService);
}
