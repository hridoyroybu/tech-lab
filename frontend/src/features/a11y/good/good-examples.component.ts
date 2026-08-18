import { Component, ElementRef, HostListener, ViewChild } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-good-examples',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './good-examples.component.html',
  styleUrl: './good-examples.component.scss',
})
export class GoodExamplesComponent {
  @ViewChild('modalContainer') modalContainer!: ElementRef<HTMLElement>;
  @ViewChild('modalClose') modalClose!: ElementRef<HTMLButtonElement>;
  @ViewChild('modalTrigger') modalTrigger!: ElementRef<HTMLButtonElement>;

  username      = '';
  password      = '';
  btnClicked    = false;
  goodModalOpen = false;
  goodEmail     = '';
  showGoodError = false;
  isGoodLoading = false;

  handleLogin(): void {
    console.log('Form submitted accessibly');
  }

  semanticClick(): void {
    this.btnClicked = true;
    setTimeout(() => (this.btnClicked = false), 2500);
  }

  openGoodModal(): void {
    this.goodModalOpen = true;
    setTimeout(() => this.modalClose?.nativeElement.focus(), 50);
  }

  closeGoodModal(): void {
    this.goodModalOpen = false;
    setTimeout(() => this.modalTrigger?.nativeElement.focus(), 50);
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.goodModalOpen) this.closeGoodModal();
  }

  trapFocus(event: KeyboardEvent): void {
    if (event.key !== 'Tab') return;

    const modal = this.modalContainer.nativeElement;
    const focusable = Array.from(
      modal.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), textarea, input, select, [tabindex]:not([tabindex="-1"])'
      )
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey) {
      if (document.activeElement === first) {
        event.preventDefault();
        last.focus();
      }
    } else {
      if (document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  }

  goodNav(event: Event): void {
    event.preventDefault();
    alert('Navigation triggered — works with keyboard too!');
  }

  triggerGoodValidation(): void {
    this.showGoodError = !this.goodEmail.includes('@');
  }

  triggerGoodLoading(): void {
    this.isGoodLoading = true;
    setTimeout(() => (this.isGoodLoading = false), 2500);
  }
}
