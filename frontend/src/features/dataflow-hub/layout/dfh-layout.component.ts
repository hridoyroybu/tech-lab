import { Component } from '@angular/core';
import { RouterOutlet, RouterLink, RouterLinkActive } from '@angular/router';
import { PlainIntroComponent } from '../../../shared/components/plain-intro/plain-intro.component';

@Component({
  selector: 'app-dfh-layout',
  standalone: true,
  imports: [RouterOutlet, RouterLink, RouterLinkActive, PlainIntroComponent],
  template: `
    <div class="dfh-feature">
      <app-plain-intro topic="dataflow-hub" />
      <div class="dfh-tabs">
        <a routerLink="/dataflow-hub" routerLinkActive="active" [routerLinkActiveOptions]="{exact: true}" class="tab-link">Workbench</a>
        <a routerLink="/dataflow-hub/jobs" routerLinkActive="active" [routerLinkActiveOptions]="{exact: false}" class="tab-link">Jobs</a>
      </div>
      <div class="dfh-content">
        <router-outlet></router-outlet>
      </div>
    </div>
  `,
  styles: [`
    .dfh-feature {
      padding: 0;
    }
    .dfh-tabs {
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
    .dfh-content {
      padding-bottom: 2rem;
    }
  `]
})
export class DfhLayoutComponent {}
