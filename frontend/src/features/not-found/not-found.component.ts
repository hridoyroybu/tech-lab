import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';

@Component({
  selector: 'app-not-found',
  standalone: true,
  imports: [RouterLink],
  template: `
    <div class="nf-wrap">
      <div class="nf-card">
        <div class="nf-code">404</div>
        <div class="nf-flask">⚗️</div>
        <h1 class="nf-title">Page Not Found</h1>
        <p class="nf-desc">
          The experiment you're looking for doesn't exist — or has been
          moved to a different lab bench.
        </p>
        <a routerLink="/" class="nf-btn">← Back to Home</a>
      </div>
    </div>
  `,
  styles: [`
    .nf-wrap {
      display: flex;
      align-items: center;
      justify-content: center;
      min-height: 60vh;
      padding: 2rem;
    }

    .nf-card {
      text-align: center;
      max-width: 420px;
    }

    .nf-code {
      font-size: 6rem;
      font-weight: 800;
      line-height: 1;
      background: linear-gradient(135deg, #6366f1, #8b5cf6);
      -webkit-background-clip: text;
      -webkit-text-fill-color: transparent;
      background-clip: text;
      letter-spacing: -0.04em;
    }

    .nf-flask {
      font-size: 2.5rem;
      margin: 0.5rem 0;
    }

    .nf-title {
      font-size: 1.5rem;
      font-weight: 700;
      color: #0f172a;
      margin: 0.5rem 0 0.75rem;
    }

    .nf-desc {
      color: #64748b;
      font-size: 0.95rem;
      line-height: 1.6;
      margin: 0 0 1.75rem;
    }

    .nf-btn {
      display: inline-block;
      padding: 0.6rem 1.4rem;
      background: #6366f1;
      color: #fff;
      border-radius: 8px;
      text-decoration: none;
      font-weight: 600;
      font-size: 0.9rem;
      transition: background 0.15s;

      &:hover {
        background: #4f46e5;
      }
    }
  `],
})
export class NotFoundComponent {}
