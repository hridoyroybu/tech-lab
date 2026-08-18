import { Component, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface QueryResult {
  sql: string;
  results: { id: number; username: string; email: string; role: string }[];
  rowCount: number;
  injected: boolean;
  error?: string;
}

interface Payload {
  label: string;
  value: string;
}

@Component({
  selector: 'app-sql-injection',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './sql-injection.component.html',
  styleUrl: './sql-injection.component.scss',
})
export class SqlInjectionComponent {
  readonly apiBaseUrl = environment.apiBaseUrl;

  searchTerm = signal('');
  vulnerableResult = signal<QueryResult | null>(null);
  safeResult = signal<QueryResult | null>(null);
  loading = signal<'none' | 'vulnerable' | 'safe'>('none');

  readonly payloads: Payload[] = [
    { label: 'Normal lookup',  value: 'alice' },
    { label: 'Dump all rows',  value: "' OR '1'='1" },
    { label: 'Admin bypass',   value: "admin'--" },
    { label: 'DROP TABLE',     value: "'; DROP TABLE users; --" },
  ];

  constructor(private http: HttpClient) {}

  usePayload(value: string): void {
    this.searchTerm.set(value);
  }

  onSearchInput(event: Event): void {
    this.searchTerm.set((event.target as HTMLInputElement).value);
  }

  /**
   * Hits the intentionally-unsafe endpoint that interpolates the search term
   * directly into SQL — the response shows the executed SQL and whether the
   * injection succeeded (e.g. dumped all rows).
   */
  runVulnerable(): void {
    this.loading.set('vulnerable');
    this.http
      .post<QueryResult>(`${this.apiBaseUrl}/api/sql-injection/vulnerable`, {
        searchTerm: this.searchTerm(),
      })
      .subscribe({
        next: result => {
          this.vulnerableResult.set(result);
          this.loading.set('none');
        },
        error: err => {
          this.vulnerableResult.set({
            sql: '',
            results: [],
            rowCount: 0,
            injected: false,
            error: err.message ?? 'Request failed',
          });
          this.loading.set('none');
        },
      });
  }

  /**
   * Hits the parameterized-query endpoint — the same payloads are treated as
   * literal strings, demonstrating that proper placeholders neutralize injection.
   */
  runSafe(): void {
    this.loading.set('safe');
    this.http
      .post<QueryResult>(`${this.apiBaseUrl}/api/sql-injection/safe`, {
        searchTerm: this.searchTerm(),
      })
      .subscribe({
        next: result => {
          this.safeResult.set(result);
          this.loading.set('none');
        },
        error: err => {
          this.safeResult.set({
            sql: '',
            results: [],
            rowCount: 0,
            injected: false,
            error: err.message ?? 'Request failed',
          });
          this.loading.set('none');
        },
      });
  }
}
