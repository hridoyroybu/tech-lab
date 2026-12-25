import { Component, HostListener, ElementRef, ViewChild, OnDestroy } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { AuthService } from '../../../core/auth/auth.service';
import { ThemeMode, ThemeService } from '../../../core/theme/theme.service';
import { FeatureItem } from '../../data/features.data';
import { availableFeatures } from '../../../core/config/app-mode';

interface SearchResult extends FeatureItem {
  matchedTag?: string;
  highlightedTitle: string;
}

@Component({
  selector: 'app-nav',
  standalone: true,
  imports: [RouterLink, CommonModule, FormsModule],
  templateUrl: './nav.component.html',
  styleUrl: './nav.component.scss',
})
export class NavComponent implements OnDestroy {
  @ViewChild('searchInput') searchInputRef!: ElementRef<HTMLInputElement>;

  profileOpen  = false;
  searchQuery  = '';
  searchOpen   = false;
  selectedIndex = -1;

  sessionRemainingTime = '';
  private timerInterval: any = null;

  constructor(
    private auth: AuthService,
    private router: Router,
    private themeService: ThemeService,
  ) {}

  get user() { return this.auth.getUser(); }
  get savedUser() { return this.auth.getSavedUserInfo(); }
  get theme(): ThemeMode { return this.themeService.theme(); }

  get initials(): string {
    const u = this.savedUser ?? this.user;
    if (!u) return '?';
    const email = u.email;
    return email.split(/[\s@]/).filter(Boolean).slice(0, 2).map((w: string) => w[0].toUpperCase()).join('');
  }

  // ── Search ──────────────────────────────────────────────

  get searchResults(): SearchResult[] {
    const q = this.searchQuery.trim().toLowerCase();
    if (!q) return [];

    return availableFeatures()
      .filter(f =>
        f.title.toLowerCase().includes(q) ||
        f.description.toLowerCase().includes(q) ||
        f.group.toLowerCase().includes(q) ||
        f.tags.some(t => t.toLowerCase().includes(q))
      )
      .slice(0, 7)
      .map(f => ({
        ...f,
        highlightedTitle: this.highlight(f.title, q),
        matchedTag: f.tags.find(t => t.toLowerCase().includes(q) && !f.title.toLowerCase().includes(q)),
      }));
  }

  private highlight(text: string, query: string): string {
    const idx = text.toLowerCase().indexOf(query);
    if (idx === -1) return text;
    return (
      text.slice(0, idx) +
      `<mark>${text.slice(idx, idx + query.length)}</mark>` +
      text.slice(idx + query.length)
    );
  }

  onSearchInput(): void {
    this.searchOpen  = this.searchQuery.trim().length > 0;
    this.selectedIndex = -1;
  }

  onSearchKeydown(event: KeyboardEvent): void {
    const results = this.searchResults;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      this.selectedIndex = Math.min(this.selectedIndex + 1, results.length - 1);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      this.selectedIndex = Math.max(this.selectedIndex - 1, -1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const target = results[this.selectedIndex] ?? results[0];
      if (target) this.navigateTo(target.route);
    } else if (event.key === 'Escape') {
      this.closeSearch();
    }
  }

  navigateTo(route: string): void {
    this.closeSearch();
    this.router.navigateByUrl(route);
  }

  closeSearch(): void {
    this.searchQuery   = '';
    this.searchOpen    = false;
    this.selectedIndex = -1;
  }

  @HostListener('document:keydown', ['$event'])
  onGlobalKeydown(event: KeyboardEvent): void {
    // Ctrl+K or Cmd+K → focus search
    if ((event.ctrlKey || event.metaKey) && event.key === 'k') {
      event.preventDefault();
      this.searchInputRef?.nativeElement.focus();
      this.searchInputRef?.nativeElement.select();
    }
    // Escape closes profile too
    if (event.key === 'Escape') {
      this.closeProfile();
      this.closeSearch();
    }
  }

  // Click outside search dropdown to close
  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (!target.closest('.search-wrap')) {
      this.closeSearch();
    }
    if (!target.closest('.nav-user')) {
      this.closeProfile();
    }
  }

  ngOnDestroy(): void {
    this.stopTimer();
  }

  // ── Profile ─────────────────────────────────────────────

  toggleProfile(): void {
    this.profileOpen = !this.profileOpen;
    if (this.profileOpen) {
      this.startTimer();
    } else {
      this.stopTimer();
    }
  }

  closeProfile(): void  {
    this.profileOpen = false;
    this.stopTimer();
  }

  login(): void  { this.auth.login(); }
  logout(): void {
    this.profileOpen = false;
    this.stopTimer();
    this.auth.logout();
  }

  setTheme(theme: ThemeMode): void {
    this.themeService.setTheme(theme);
  }

  private startTimer(): void {
    this.stopTimer();
    this.updateRemainingTime();
    this.timerInterval = setInterval(() => {
      this.updateRemainingTime();
    }, 1000);
  }

  private stopTimer(): void {
    if (this.timerInterval) {
      clearInterval(this.timerInterval);
      this.timerInterval = null;
    }
  }

  private updateRemainingTime(): void {
    const expiresAt = this.auth.getExpiresAt();
    if (!expiresAt) {
      this.sessionRemainingTime = 'Expired';
      return;
    }
    const diff = expiresAt - Date.now();
    if (diff <= 0) {
      this.sessionRemainingTime = 'Expired';
      this.stopTimer();
      return;
    }
    const totalSecs = Math.floor(diff / 1000);
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    this.sessionRemainingTime = `${mins}:${secs.toString().padStart(2, '0')}`;
  }
}
