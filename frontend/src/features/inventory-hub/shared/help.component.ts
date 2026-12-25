import { Component, ElementRef, Input, ViewChild } from '@angular/core';
import { GLOSSARY, GlossaryKey } from './glossary';

let nextId = 0;

/**
 * A small "?" that explains the word next to it. Works with mouse, keyboard
 * and touch. Usage: <th>Net <app-ih-help key="net" /></th>
 */
@Component({
  selector: 'app-ih-help',
  standalone: true,
  template: `
    <button #icon type="button" class="q" aria-label="What does this mean?" [attr.aria-describedby]="box ? id : null"
            (mouseenter)="open()" (mouseleave)="close()" (focus)="open()" (blur)="close()"
            (click)="$event.stopPropagation(); open()" (keydown.escape)="close()">?</button>
    @if (box) { <span class="box" role="tooltip" [id]="id" [style.left.px]="box.left" [style.top.px]="box.top">{{ text }}</span> }
  `,
  styles: [`
    :host { display: inline-block; }
    .q { width: 15px; height: 15px; padding: 0; border: 1px solid #94a3b8; border-radius: 50%; background: #fff; color: #475569;
         font-size: 10px; font-weight: 700; line-height: 1; cursor: help; vertical-align: 1px; }
    .q:hover, .q:focus-visible { border-color: #0f766e; background: #ccfbf1; color: #115e59; outline: none; }
    .box { position: fixed; z-index: 1000; width: 260px; padding: 9px 11px; border-radius: 6px; background: #0f172a; color: #f1f5f9;
           font-size: 0.8rem; font-weight: 400; line-height: 1.45; text-align: left; text-transform: none; white-space: normal;
           letter-spacing: 0; box-shadow: 0 8px 24px rgba(15, 23, 42, 0.25); pointer-events: none; }
  `],
})
export class HelpComponent {
  @Input({ required: true }) key!: GlossaryKey;
  @ViewChild('icon') icon!: ElementRef<HTMLElement>;
  readonly id = `ih-help-${nextId++}`;
  box: { left: number; top: number } | null = null;

  get text(): string { return GLOSSARY[this.key]; }

  open(): void {
    const r = this.icon.nativeElement.getBoundingClientRect();
    this.box = { left: Math.max(8, Math.min(r.left - 120, window.innerWidth - 276)), top: r.bottom + 8 };
  }
  close(): void { this.box = null; }
}
