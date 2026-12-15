import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';

@Component({
  selector: 'app-sh-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive],
  template: `
    <div class="sh-feature">
      <div class="sh-tabs">
        <a routerLink="/scale-hub" routerLinkActive="active" [routerLinkActiveOptions]="{exact: true}" class="tab-link">Control center</a>
        <a routerLink="/scale-hub/payments" routerLinkActive="active" class="tab-link">Payments sandbox</a>
        <a routerLink="/scale-hub/shards" routerLinkActive="active" class="tab-link">Shards</a>
        <a routerLink="/scale-hub/events" routerLinkActive="active" class="tab-link">Event pipeline</a>
        <a routerLink="/scale-hub/load" routerLinkActive="active" class="tab-link">Load &amp; overload</a>
        <a routerLink="/scale-hub/labs" routerLinkActive="active" class="tab-link">Labs</a>
      </div>
      <div class="sh-content">
        <router-outlet></router-outlet>
      </div>
    </div>
  `,
  styles: [`
    .sh-feature {
      padding: 0;
    }
    .sh-tabs {
      display: flex;
      gap: 1rem;
      border-bottom: 1px solid var(--border);
      margin-bottom: 1rem;
      padding: 0 0.5rem;
    }
    .tab-link {
      padding: 0.75rem 0.5rem;
      color: var(--text-secondary);
      text-decoration: none;
      font-weight: 500;
      font-size: 0.95rem;
      border-bottom: 2px solid transparent;
      margin-bottom: -1px;
      transition: all 0.2s;
    }
    .tab-link:hover {
      color: var(--text-primary);
    }
    .tab-link.active {
      color: var(--brand);
      border-bottom-color: var(--brand);
    }
    .sh-content {
      padding-bottom: 2rem;
    }
  `]
})
export class ShLayoutComponent {}
