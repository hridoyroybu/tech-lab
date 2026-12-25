import { Component, Input } from '@angular/core';

/** Shows the real method calls a demo made, newest first. */
@Component({
  selector: 'app-calls',
  standalone: true,
  styleUrl: './demo.scss',
  template: `
    <ul class="calls" aria-label="Method calls, newest first" tabindex="0">
      @for (line of lines; track $index) { <li>{{ line }}</li> } @empty { <li class="empty">// the method calls behind the buttons appear here</li> }
    </ul>
  `,
})
export class CallsComponent {
  @Input({ required: true }) lines: readonly string[] = [];
}

/** Keeps the last calls, newest first. */
export function addCall(lines: readonly string[], line: string): string[] {
  return [line, ...lines].slice(0, 30);
}

export const euro = (cents: number) => (cents / 100).toFixed(2);
