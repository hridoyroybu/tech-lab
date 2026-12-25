import { Component, Input } from '@angular/core';
import { CommonModule } from '@angular/common';
import { PLAIN_INTROS, PlainIntro } from '../../data/plain-intros.data';

const STORAGE_KEY = 'tech-lab.plain-intro.collapsed';

/**
 * Beginner-first box shown under a page header:
 * an everyday analogy, the problem the topic solves, the words the page
 * uses, the few things worth remembering, and the most common mistake.
 *
 * Usage: <app-plain-intro topic="internet" />  (text lives in plain-intros.data.ts)
 */
@Component({
  selector: 'app-plain-intro',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './plain-intro.component.html',
  styleUrl: './plain-intro.component.scss',
})
export class PlainIntroComponent {
  @Input({ required: true }) topic!: string;

  /** One switch for all pages: once a reader hides the box, it stays hidden. */
  collapsed = readCollapsed();

  get intro(): PlainIntro | undefined {
    return PLAIN_INTROS[this.topic];
  }

  toggle(): void {
    this.collapsed = !this.collapsed;
    try {
      localStorage.setItem(STORAGE_KEY, this.collapsed ? '1' : '0');
    } catch {
      /* storage blocked: keep the in-memory state */
    }
  }
}

function readCollapsed(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}
