import { Component } from '@angular/core';

@Component({
  selector: 'app-footer',
  standalone: true,
  template: `
    <footer class="footer">
      <span class="footer-brand">
        <svg class="footer-logo" viewBox="0 0 32 32" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
          <path d="M12 4h8M13 4v8L7 20a3 3 0 002.5 4.5h13A3 3 0 0025 20l-6-8V4" stroke="#a5b4fc" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          <circle cx="12" cy="21" r="1.5" fill="#6366f1"/>
          <circle cx="17" cy="19" r="1" fill="#818cf8"/>
          <circle cx="20" cy="22" r="0.75" fill="#c4b5fd"/>
        </svg>
        Tech Lab
      </span>
      <span class="footer-sep">·</span>
      <span class="footer-note">A hands-on engineering reference app</span>
      <span class="footer-sep">·</span>
      <span class="footer-stack">Angular · Node.js · AWS · Socket.io</span>
    </footer>
  `,
  styles: [`
    .footer {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 0.6rem;
      padding: 0.65rem 1.5rem;
      background: #0f172a;
      border-top: 1px solid #1e293b;
      font-size: 0.75rem;
      flex-shrink: 0;
      flex-wrap: wrap;
    }

    .footer-brand {
      display: flex;
      align-items: center;
      gap: 0.35rem;
      color: #e2e8f0;
      font-weight: 700;
      letter-spacing: 0.02em;
    }

    .footer-logo {
      width: 16px;
      height: 16px;
      flex-shrink: 0;
    }

    .footer-sep {
      color: #334155;
    }

    .footer-note {
      color: #64748b;
    }

    .footer-stack {
      color: #475569;
      font-family: 'Cascadia Code', 'Fira Code', monospace;
    }
  `],
})
export class FooterComponent {}
