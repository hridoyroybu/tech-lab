/**
 * Shared TypeScript interfaces for DataFlowHub.
 * Used across routes, services, and the worker process.
 */

export type JobStatus =
  | 'uploaded'
  | 'queued'
  | 'processing'
  | 'generating_result'
  | 'retrying'    // attempt failed, BullMQ will run it again after backoff
  | 'completed'
  | 'failed'      // final: all attempts used, or a non-retryable error
  | 'cancelled';  // deleted by the user while queued/processing

/** Statuses in which the job may still be touched by the queue/worker. */
export const ACTIVE_JOB_STATUSES: readonly JobStatus[] = [
  'uploaded', 'queued', 'processing', 'generating_result', 'retrying',
];

export type ProcessingType = 'validation' | 'dedup' | 'transform';

export const PROCESSING_TYPES: readonly ProcessingType[] = ['validation', 'dedup', 'transform'];

export type UserRole = 'owner' | 'admin' | 'member';

export interface Organization {
  id: string;
  name: string;
  slug: string;
  max_file_size: number;
  max_concurrent: number;
  created_at: Date;
  updated_at: Date;
}

export interface ExternalUserMapping {
  id: string;
  external_id: string;
  email: string;
  role: UserRole;
  organization_id: string;
  created_at: Date;
  updated_at: Date;
}

export interface Job {
  id: string;
  organization_id: string;
  user_id: string;
  external_user_id: string;
  file_name: string;
  original_file_path: string;
  processing_type: ProcessingType;
  validation_rules: Record<string, unknown>;
  status: JobStatus;
  progress: number;
  total_rows: number;
  processed_rows: number;
  valid_rows: number;
  invalid_rows: number;
  error_message: string | null;
  retry_count: number;
  max_retries: number;
  lock_token: string | null;
  locked_at: Date | null;
  started_at: Date | null;
  completed_at: Date | null;
  processing_time_ms: number | null;
  created_at: Date;
  updated_at: Date;
  deleted_at: Date | null;
  events?: JobEvent[];
  processed_files?: ProcessedFile[];
}

export interface JobEvent {
  id: string;
  job_id: string;
  event_type: string;
  message: string | null;
  metadata: Record<string, unknown>;
  created_at: Date;
}

export interface ProcessedFile {
  id: string;
  job_id: string;
  file_type: 'clean' | 'invalid' | 'summary';
  file_name: string;
  file_path?: string;
  file_size: number;
  created_at: Date;
}

export interface AuditLogEntry {
  id: string;
  organization_id: string;
  user_id: string | null;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  metadata: Record<string, unknown>;
  ip_address: string | null;
  request_id: string | null;
  created_at: Date;
}

export interface DashboardStats {
  total_jobs: number;
  processing_jobs: number;
  completed_jobs: number;
  failed_jobs: number;
  avg_processing_time_ms: number;
}

export interface PaginationParams {
  page: number;
  limit: number;
  offset: number;
}

export interface PaginatedResult<T> {
  data: T[];
  pagination: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}
