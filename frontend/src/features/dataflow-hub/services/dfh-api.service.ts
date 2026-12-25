import { Injectable } from '@angular/core';
import { HttpClient, HttpHeaders } from '@angular/common/http';
import { environment } from '../../../environments/environment';
import { firstValueFrom } from 'rxjs';

export interface DfhHealth {
  status: 'ok' | 'degraded';
  service: string;
  uptime: number;
  timestamp: string;
  checks?: Record<string, { ok: boolean; message: string }>;
}

export interface DfhJob {
  id: string;
  file_name: string;
  processing_type: string;
  status: string;
  progress: number;
  total_rows?: number;
  processed_rows?: number;
  valid_rows?: number;
  invalid_rows?: number;
  error_message?: string | null;
  created_at: string;
  updated_at?: string;
  completed_at?: string | null;
  events?: Array<{ id: string; event_type: string; message: string; created_at: string }>;
  processed_files?: Array<{ id: string; file_type: string; file_name: string; file_size: number; created_at: string }>;
}

@Injectable({ providedIn: 'root' })
export class DfhApiService {
  private baseUrl = `${environment.apiBaseUrl}/prod`;

  constructor(private http: HttpClient) { }

  checkHealth() {
    return firstValueFrom(this.http.get<DfhHealth>(`${this.baseUrl}/health`));
  }

  /**
   * Upload a CSV and create a job.
   *
   * `idempotencyKey` should be generated once per user action (one click of
   * "Upload") and reused if that same action is retried — the server then
   * returns the original job instead of creating a duplicate.
   */
  async uploadJob(
    file: File,
    processingType: string,
    validationRules: string,
    idempotencyKey: string = newIdempotencyKey(),
  ): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('processingType', processingType);
    formData.append('validationRules', validationRules);

    const headers = new HttpHeaders({ 'Idempotency-Key': idempotencyKey });
    return firstValueFrom(this.http.post(`${this.baseUrl}/jobs/upload`, formData, { headers }));
  }

  async getJobs(limit = 10, offset = 0): Promise<{ data: DfhJob[]; pagination: any }> {
    return firstValueFrom(this.http.get<{ data: DfhJob[]; pagination: any }>(`${this.baseUrl}/jobs?limit=${limit}&offset=${offset}`));
  }

  async getJobById(id: string): Promise<DfhJob> {
    return firstValueFrom(this.http.get<DfhJob>(`${this.baseUrl}/jobs/${id}`));
  }

  /**
   * Delete a job. Resolves to `'deleted'` (204) or `'cancelling'` (202 — the
   * worker is stopping it; it is already hidden from listings).
   */
  async deleteJob(id: string): Promise<'deleted' | 'cancelling'> {
    const res = await firstValueFrom(
      this.http.delete(`${this.baseUrl}/jobs/${id}`, { observe: 'response' }),
    );
    return res.status === 202 ? 'cancelling' : 'deleted';
  }

  /**
   * Download a result file. Fetched as a blob (the request needs the auth
   * header, which a plain <a href> cannot send) and saved via a temporary
   * object URL.
   */
  async downloadResult(id: string, type: 'clean' | 'invalid', fallbackName: string): Promise<void> {
    const res = await firstValueFrom(
      this.http.get(`${this.baseUrl}/jobs/${id}/download/${type}`, { responseType: 'blob', observe: 'response' }),
    );
    const fileName = fileNameFromDisposition(res.headers.get('content-disposition')) ?? fallbackName;
    const url = URL.createObjectURL(res.body as Blob);
    try {
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName;
      a.click();
    } finally {
      // Give the browser a moment to start the download before revoking.
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
  }
}

/** Statuses after which a job will not change any more. */
export const DFH_TERMINAL_STATUSES = ['completed', 'failed', 'cancelled'];

/** Random key for the Idempotency-Key header (server accepts [A-Za-z0-9_-]{8,100}). */
export function newIdempotencyKey(): string {
  return crypto.randomUUID();
}

function fileNameFromDisposition(header: string | null): string | null {
  if (!header) return null;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) return decodeURIComponent(utf8[1]);
  const plain = /filename="?([^";]+)"?/i.exec(header);
  return plain ? plain[1] : null;
}
