import { Component, Input } from '@angular/core';

interface Piece { text: string; kind: 'plain' | 'code' | 'strong' }

/**
 * Text with a little markup: `code` and **bold**. Lets lesson text live in data
 * files without using innerHTML. Usage: <app-inline text="Call `park()` first" />
 */
@Component({
  selector: 'app-inline',
  standalone: true,
  template: `@for (p of pieces; track $index) {@switch (p.kind) {@case ('code') {<code>{{ p.text }}</code>}@case ('strong') {<strong>{{ p.text }}</strong>}@default {{{ p.text }}}}}`,
  styles: [`
    code { padding: 0.08em 0.35em; border-radius: 4px; background: var(--bg-code); color: var(--text-heading);
           font: 0.9em Consolas, Menlo, 'Cascadia Code', monospace; overflow-wrap: anywhere; }
  `],
})
export class InlineTextComponent {
  pieces: Piece[] = [];

  @Input({ required: true }) set text(value: string) {
    this.pieces = value.split(/(`[^`]+`|\*\*[^*]+\*\*)/).filter(Boolean).map((part): Piece => {
      if (part.length > 2 && part.startsWith('`') && part.endsWith('`')) return { text: part.slice(1, -1), kind: 'code' };
      if (part.length > 4 && part.startsWith('**') && part.endsWith('**')) return { text: part.slice(2, -2), kind: 'strong' };
      return { text: part, kind: 'plain' };
    });
  }
}
