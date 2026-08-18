import { Injectable } from '@angular/core';
import { HttpClient } from '@angular/common/http';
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

  async uploadJob(file: File, processingType: string, validationRules: string): Promise<any> {
    const formData = new FormData();
    formData.append('file', file);
    formData.append('processingType', processingType);
    formData.append('validationRules', validationRules);

    return firstValueFrom(this.http.post(`${this.baseUrl}/jobs/upload`, formData));
  }

  async getJobs(limit = 10, offset = 0): Promise<{ data: DfhJob[]; pagination: any }> {
    return firstValueFrom(this.http.get<{ data: DfhJob[]; pagination: any }>(`${this.baseUrl}/jobs?limit=${limit}&offset=${offset}`));
  }

  async getJobById(id: string): Promise<DfhJob> {
    return firstValueFrom(this.http.get<DfhJob>(`${this.baseUrl}/jobs/${id}`));
  }
}
