import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { Subscription } from 'rxjs';
import { DFH_TERMINAL_STATUSES, DfhApiService, DfhJob } from '../services/dfh-api.service';

@Component({
  selector: 'app-dfh-job-detail',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="job-detail-container" *ngIf="job">
      <div class="header-row">
        <div class="title-area">
          <a routerLink="/dataflow-hub/jobs" class="back-btn">← Jobs</a>
          <h2>{{ job.file_name }}</h2>
        </div>
        <div class="header-actions">
          <span class="badge status-badge" [ngClass]="job.status">{{ job.status }}</span>
          <span class="live-dot" *ngIf="polling" title="Updating live">live</span>
          <button type="button" class="action-btn danger" (click)="deleteJob()" [disabled]="deleting">
            {{ deleting ? 'Deleting…' : 'Delete job' }}
          </button>
        </div>
      </div>

      <div class="error-box" *ngIf="actionError">{{ actionError }}</div>

      <div class="detail-card">
        <div class="info-grid">
          <div class="info-item">
            <label>Job ID</label>
            <div class="val font-mono">{{ job.id }}</div>
          </div>
          <div class="info-item">
            <label>Type</label>
            <div class="val">{{ job.processing_type }}</div>
          </div>
          <div class="info-item">
            <label>Created</label>
            <div class="val">{{ job.created_at | date:'medium' }}</div>
          </div>
          <div class="info-item">
            <label>Progress</label>
            <div class="val">{{ job.progress }}%</div>
          </div>
          <div class="info-item">
            <label>Rows</label>
            <div class="val">{{ job.valid_rows || 0 }} valid / {{ job.invalid_rows || 0 }} invalid</div>
          </div>
        </div>

        <div class="progress-section" *ngIf="!isTerminal(job.status)">
          <div class="progress-bar-lg">
            <div class="progress-fill" [style.width]="job.progress + '%'"></div>
          </div>
        </div>
      </div>
      
      <div class="error-box" *ngIf="job.error_message">{{ job.error_message }}</div>

      <div class="result-grid">
        <section class="detail-card">
          <h3>Event timeline</h3>
          <div class="timeline" *ngIf="job.events?.length; else noEvents">
            <div class="event-row" *ngFor="let event of job.events">
              <span class="event-dot"></span>
              <div>
                <strong>{{ event.event_type }}</strong>
                <p>{{ event.message }}</p>
                <small>{{ event.created_at | date:'medium' }}</small>
              </div>
            </div>
          </div>
          <ng-template #noEvents>
            <p class="muted">No events recorded yet.</p>
          </ng-template>
        </section>

        <section class="detail-card">
          <h3>Processed files</h3>
          <div class="file-list" *ngIf="job.processed_files?.length; else noFiles">
            <div class="file-row" *ngFor="let file of job.processed_files">
              <span class="file-type">{{ file.file_type }}</span>
              <span class="file-name">{{ file.file_name }}</span>
              <span class="file-size">{{ (file.file_size / 1024).toFixed(1) }} KB</span>
              <button
                type="button"
                class="action-btn"
                *ngIf="file.file_type === 'clean' || file.file_type === 'invalid'"
                (click)="download(file.file_type, file.file_name)"
                [disabled]="downloading === file.file_type">
                {{ downloading === file.file_type ? 'Downloading…' : 'Download' }}
              </button>
            </div>
          </div>
          <ng-template #noFiles>
            <p class="muted">Output files appear after the worker completes the job.</p>
          </ng-template>
        </section>
      </div>
    </div>

    <div class="detail-card" *ngIf="!job && loadError">
      <p class="muted">{{ loadError }}</p>
      <a routerLink="/dataflow-hub/jobs" class="back-btn">← Back to jobs</a>
    </div>
  `,
  styles: [`
    .header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 2rem; }
    .title-area { display: flex; align-items: center; gap: 1rem; }
    .back-btn { color: var(--text-muted); text-decoration: none; padding: 0.25rem 0.5rem; border-radius: var(--radius-sm); transition: background 0.2s; }
    .back-btn:hover { background: var(--bg-subtle); color: var(--text-primary); }
    h2 { margin: 0; font-weight: 600; color: var(--text-heading); }
    
    .badge { padding: 0.35rem 0.75rem; border-radius: 999px; font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; }
    .status-badge.uploaded { background: var(--bg-subtle); color: var(--text-secondary); }
    .status-badge.queued { background: var(--warning-bg); color: var(--warning-text); }
    .status-badge.processing { background: var(--brand-light); color: var(--brand-text); }
    .status-badge.completed { background: var(--success-bg); color: var(--success-text); }
    .status-badge.failed { background: var(--error-bg); color: var(--error-text); }
    .status-badge.retrying { background: var(--warning-bg); color: var(--warning-text); }
    .status-badge.cancelled { background: var(--bg-subtle); color: var(--text-muted); }

    .header-actions { display: flex; align-items: center; gap: 0.75rem; }
    .live-dot { font-size: 0.7rem; font-weight: 700; text-transform: uppercase; color: var(--success-text); }
    .live-dot::before { content: ''; display: inline-block; width: 0.5rem; height: 0.5rem; margin-right: 0.3rem; border-radius: 50%; background: var(--success-text); animation: dfh-pulse 1.2s ease-in-out infinite; }
    @keyframes dfh-pulse { 50% { opacity: 0.3; } }
    .action-btn { border: 1px solid var(--border); background: var(--bg-surface); color: var(--text-primary); border-radius: 6px; padding: 0.35rem 0.75rem; font-size: 0.8rem; font-weight: 600; cursor: pointer; }
    .action-btn:hover:not(:disabled) { background: var(--bg-subtle); }
    .action-btn:disabled { opacity: 0.6; cursor: default; }
    .action-btn.danger { color: var(--error-text); border-color: var(--error-text); }

    .detail-card { background: var(--bg-surface); border-radius: var(--radius-md); border: 1px solid var(--border); padding: 1.5rem; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
    
    .info-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 1.5rem; margin-bottom: 1.5rem; }
    .info-item label { display: block; color: var(--text-muted); font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.5px; margin-bottom: 0.25rem; font-weight: 600; }
    .info-item .val { color: var(--text-primary); font-weight: 500; }
    .font-mono { font-family: monospace; font-size: 0.875rem; background: var(--bg-code); padding: 0.1em 0.3em; border-radius: 4px; }
    
    .progress-bar-lg { width: 100%; height: 12px; background: var(--border); border-radius: 6px; overflow: hidden; }
    .progress-fill { height: 100%; background: var(--brand); transition: width 0.3s; }
    .result-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(280px, 0.7fr); gap: 1rem; margin-top: 1rem; }
    h3 { margin: 0 0 0.75rem; color: var(--text-heading); font-size: 1rem; }
    .timeline { display: grid; gap: 0.75rem; }
    .event-row { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: 0.7rem; }
    .event-dot { width: 0.7rem; height: 0.7rem; border-radius: 50%; background: var(--brand); margin-top: 0.25rem; }
    .event-row strong { color: var(--text-primary); text-transform: uppercase; font-size: 0.75rem; }
    .event-row p { margin: 0.15rem 0; color: var(--text-secondary); }
    .event-row small, .muted { color: var(--text-muted); }
    .file-list { display: grid; gap: 0.5rem; }
    .file-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto auto; gap: 0.6rem; align-items: center; border: 1px solid var(--border); border-radius: 6px; padding: 0.6rem; }
    .file-type { color: var(--brand-text); background: var(--brand-light); border-radius: 999px; padding: 0.15rem 0.45rem; font-size: 0.72rem; font-weight: 700; text-transform: uppercase; }
    .file-name { overflow-wrap: anywhere; color: var(--text-primary); }
    .file-size { color: var(--text-muted); font-size: 0.78rem; }
    .error-box { margin: 1rem 0 0; border: 1px solid var(--error-text); color: var(--error-text); background: var(--error-bg); border-radius: 6px; padding: 0.65rem; }
    .status-badge.generating_result { background: var(--warning-bg); color: var(--warning-text); }
    @media (max-width: 860px) {
      .header-row, .title-area { align-items: flex-start; flex-direction: column; }
      .result-grid { grid-template-columns: 1fr; }
    }
  `]
})
export class DfhJobDetailComponent implements OnInit, OnDestroy {
  job: DfhJob | null = null;
  loadError = '';
  actionError = '';
  polling = false;
  deleting = false;
  downloading: 'clean' | 'invalid' | null = null;

  /**
   * Live progress: poll while the job is still moving, stop once it reaches a
   * terminal status. Starts at 1.5 s and backs off to 10 s if the job sits
   * unchanged (e.g. waiting in the queue) or requests fail, so an idle tab
   * costs almost nothing. Polling pauses while the tab is hidden.
   */
  private static readonly MIN_POLL_MS = 1500;
  private static readonly MAX_POLL_MS = 10_000;
  private pollDelay = DfhJobDetailComponent.MIN_POLL_MS;
  private pollTimer: ReturnType<typeof setTimeout> | null = null;
  private currentId: string | null = null;
  private destroyed = false;
  private sub?: Subscription;

  constructor(private api: DfhApiService, private route: ActivatedRoute, private router: Router) {}

  ngOnInit() {
    this.sub = this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.stopPolling();
        this.currentId = id;
        this.job = null;
        this.loadError = '';
        this.pollDelay = DfhJobDetailComponent.MIN_POLL_MS;
        void this.loadJob(id);
      }
    });
  }

  ngOnDestroy() {
    this.destroyed = true;
    this.stopPolling();
    this.sub?.unsubscribe();
  }

  isTerminal(status: string): boolean {
    return DFH_TERMINAL_STATUSES.includes(status);
  }

  async loadJob(id: string) {
    try {
      const previous = this.job;
      this.job = await this.api.getJobById(id);
      this.loadError = '';
      const changed = !previous
        || previous.status !== this.job.status
        || previous.progress !== this.job.progress
        || (previous.events?.length ?? 0) !== (this.job.events?.length ?? 0);
      this.pollDelay = changed
        ? DfhJobDetailComponent.MIN_POLL_MS
        : Math.min(this.pollDelay * 1.5, DfhJobDetailComponent.MAX_POLL_MS);
    } catch (err) {
      if (err instanceof HttpErrorResponse && err.status === 404) {
        this.job = null;
        this.loadError = 'This job no longer exists (it may have been deleted).';
        this.stopPolling();
        return;
      }
      console.error('Failed to load job', err);
      if (!this.job) this.loadError = 'Could not load this job. Retrying…';
      this.pollDelay = Math.min(this.pollDelay * 2, DfhJobDetailComponent.MAX_POLL_MS);
    }

    if (!this.job || !this.isTerminal(this.job.status)) {
      this.schedulePoll(id);
    } else {
      this.stopPolling();
    }
  }

  async download(type: 'clean' | 'invalid', fileName: string) {
    if (!this.job) return;
    this.actionError = '';
    this.downloading = type;
    try {
      await this.api.downloadResult(this.job.id, type, fileName);
    } catch (err) {
      this.actionError = errorMessage(err, 'Download failed.');
    } finally {
      this.downloading = null;
    }
  }

  async deleteJob() {
    if (!this.job) return;
    const running = !this.isTerminal(this.job.status);
    const prompt = running
      ? 'This job is still running. Stop it and delete it with its files?'
      : 'Delete this job and its result files?';
    if (!confirm(prompt)) return;

    this.actionError = '';
    this.deleting = true;
    try {
      await this.api.deleteJob(this.job.id);
      this.stopPolling();
      await this.router.navigate(['/dataflow-hub/jobs']);
    } catch (err) {
      this.actionError = errorMessage(err, 'Delete failed.');
    } finally {
      this.deleting = false;
    }
  }

  private schedulePoll(id: string) {
    if (this.destroyed || id !== this.currentId) return;
    this.stopPolling();
    this.polling = true;
    this.pollTimer = setTimeout(() => {
      if (document.hidden) {
        // Don't poll in a background tab; check again later.
        this.schedulePoll(id);
        return;
      }
      void this.loadJob(id);
    }, this.pollDelay);
  }

  private stopPolling() {
    if (this.pollTimer) clearTimeout(this.pollTimer);
    this.pollTimer = null;
    this.polling = false;
  }
}

function errorMessage(err: unknown, fallback: string): string {
  if (err instanceof HttpErrorResponse) {
    return err.error?.error?.message ?? (err.status === 429 ? 'Too many requests — try again shortly.' : fallback);
  }
  return fallback;
}
