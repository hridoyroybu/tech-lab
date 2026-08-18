import { Component } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';

@Component({
  selector: 'app-bad-examples',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './bad-examples.component.html',
  styleUrl: './bad-examples.component.scss',
})
export class BadExamplesComponent {
  clicked      = false;
  badModalOpen = false;
  badEmail     = '';
  showBadError = false;
  isBadLoading = false;

  fakeClick(): void {
    this.clicked = true;
    setTimeout(() => (this.clicked = false), 2000);
  }

  openBadModal(): void  { this.badModalOpen = true; }
  closeBadModal(): void { this.badModalOpen = false; }

  fakeNav(): void { alert('Navigation triggered (mouse only)'); }

  triggerBadValidation(): void {
    this.showBadError = !this.badEmail.includes('@');
  }

  triggerBadLoading(): void {
    this.isBadLoading = true;
    setTimeout(() => (this.isBadLoading = false), 2500);
  }
}
