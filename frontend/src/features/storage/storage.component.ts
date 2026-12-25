import { Component, OnInit, signal } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

type StorageType = 'local' | 'session' | 'cookie';

interface StorageEntry {
  key: string;
  value: string;
  size: number;
}

@Component({
  selector: 'app-storage',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './storage.component.html',
  styleUrl: './storage.component.scss',
})
export class StorageComponent implements OnInit {
  activeTab = signal<StorageType>('local');

  newKey = '';
  newValue = '';
  cookieMaxAge = 60; // seconds

  localEntries = signal<StorageEntry[]>([]);
  sessionEntries = signal<StorageEntry[]>([]);
  cookieEntries = signal<StorageEntry[]>([]);

  toast = signal<string | null>(null);
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnInit() {
    this.refresh();
  }

  refresh() {
    this.localEntries.set(this.readStorage(localStorage));
    this.sessionEntries.set(this.readStorage(sessionStorage));
    this.cookieEntries.set(this.readCookies());
  }

  private readStorage(s: Storage): StorageEntry[] {
    const entries: StorageEntry[] = [];
    for (let i = 0; i < s.length; i++) {
      const key = s.key(i)!;
      const value = s.getItem(key) ?? '';
      entries.push({ key, value, size: new TextEncoder().encode(key + value).length });
    }
    return entries.sort((a, b) => a.key.localeCompare(b.key));
  }

  private readCookies(): StorageEntry[] {
    if (!document.cookie) return [];
    return document.cookie.split(';').map(c => {
      const [k, ...rest] = c.trim().split('=');
      const v = rest.join('=');
      return { key: k, value: decodeURIComponent(v), size: new TextEncoder().encode(k + v).length };
    });
  }

  set() {
    if (!this.newKey.trim() || !this.newValue.trim()) return;
    const k = this.newKey.trim();
    const v = this.newValue.trim();
    switch (this.activeTab()) {
      case 'local':
        localStorage.setItem(k, v);
        break;
      case 'session':
        sessionStorage.setItem(k, v);
        break;
      case 'cookie':
        document.cookie = `${k}=${encodeURIComponent(v)}; max-age=${this.cookieMaxAge}; SameSite=Lax`;
        break;
    }
    this.newKey = '';
    this.newValue = '';
    this.refresh();
    this.showToast(`Saved "${k}"`);
  }

  delete(key: string) {
    switch (this.activeTab()) {
      case 'local':
        localStorage.removeItem(key);
        break;
      case 'session':
        sessionStorage.removeItem(key);
        break;
      case 'cookie':
        document.cookie = `${key}=; max-age=0; SameSite=Lax`;
        break;
    }
    this.refresh();
    this.showToast(`Deleted "${key}"`);
  }

  clearAll() {
    switch (this.activeTab()) {
      case 'local':
        localStorage.clear();
        break;
      case 'session':
        sessionStorage.clear();
        break;
      case 'cookie':
        this.cookieEntries().forEach(e => {
          document.cookie = `${e.key}=; max-age=0; SameSite=Lax`;
        });
        break;
    }
    this.refresh();
    this.showToast('Cleared all entries');
  }

  get entries(): StorageEntry[] {
    switch (this.activeTab()) {
      case 'local':   return this.localEntries();
      case 'session': return this.sessionEntries();
      case 'cookie':  return this.cookieEntries();
    }
  }

  get totalBytes(): number {
    return this.entries.reduce((s, e) => s + e.size, 0);
  }

  private showToast(msg: string) {
    this.toast.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => this.toast.set(null), 2000);
  }
}
