import { Component, OnDestroy, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { DFH_TERMINAL_STATUSES, DfhApiService, DfhHealth, DfhJob } from '../services/dfh-api.service';

@Component({
  selector: 'app-dfh-dashboard',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  template: `
    <div class="dfh-page">
      <section class="top-grid">
        <div class="problem-panel">
          <p class="eyebrow">CSV processing pipeline</p>
          <h1>DataFlowHub</h1>
          <p class="lede">
            Upload a CSV. The API saves it and answers at once with a job. A separate worker then checks every row in the
            background and splits the file into valid rows and invalid rows (each with its reason).
          </p>
          <div class="flow-strip" aria-label="Pipeline steps">
            <span>Gateway</span>
            <span>API</span>
            <span>Postgres</span>
            <span>Redis Queue</span>
            <span>Worker</span>
            <span>Output</span>
          </div>
        </div>

        <div class="health-panel">
          <div class="panel-head">
            <div>
              <p class="eyebrow">System status</p>
              <h2>{{ health?.status === 'ok' ? 'Ready' : 'Needs attention' }}</h2>
            </div>
            <button type="button" class="icon-btn" (click)="refresh()" title="Refresh status" aria-label="Refresh status">↻</button>
          </div>

          <div class="check-list" *ngIf="health?.checks; else healthLoading">
            <div class="check-row" *ngFor="let check of healthChecks" [class.ok]="check.ok">
              <span class="dot"></span>
              <span class="check-name">{{ check.name }}</span>
              <span class="check-message">{{ check.message }}</span>
            </div>
          </div>
          <p class="worker-hint" *ngIf="health?.checks?.['worker'] && !health?.checks?.['worker']?.ok">
            Jobs will wait until the worker runs. Start it with <code>docker compose start dataflow-hub-worker</code>.
          </p>
          <ng-template #healthLoading>
            <p class="muted">{{ healthError || 'Checking DataFlowHub services...' }}</p>
          </ng-template>
        </div>
      </section>

      <section class="workbench">
        <div class="upload-panel">
          <div class="panel-head compact">
            <div>
              <p class="eyebrow">New job</p>
              <h2>Upload CSV</h2>
            </div>
            <button type="button" class="ghost-btn" (click)="downloadSample()">Sample CSV</button>
          </div>

          <form (ngSubmit)="onSubmit()" class="upload-form">
            <label class="drop-zone" [class.active]="isDragging" [class.has-file]="selectedFile"
              (dragover)="onDragOver($event)" (dragleave)="onDragLeave($event)" (drop)="onDrop($event)">
              <input type="file" (change)="onFileSelected($event)" accept=".csv">
              <span class="drop-title">{{ selectedFile ? selectedFile.name : 'Drop CSV or browse' }}</span>
              <span class="drop-meta">
                {{ selectedFile ? ((selectedFile.size / 1024).toFixed(1) + ' KB selected') : 'Use columns like customer_id, email, amount, country' }}
              </span>
            </label>

            <div class="form-row">
              <label>
                <span>Mode</span>
                <select [(ngModel)]="processingType" name="processingType" (ngModelChange)="usePresetRules()" class="control">
                  <option value="validation">Validate rows</option>
                  <option value="dedup">Find duplicates</option>
                  <option value="transform">Normalize fields</option>
                </select>
              </label>
            </div>

            <label>
              <span>Rules JSON</span>
              <textarea [(ngModel)]="validationRules" name="validationRules" rows="6" class="control code"></textarea>
            </label>

            <div class="action-row">
              <button type="submit" class="primary-btn" [disabled]="!selectedFile || isUploading">
                {{ isUploading ? 'Uploading...' : 'Start async job' }}
              </button>
              <span class="muted" *ngIf="selectedFile">Worker result appears in Jobs.</span>
            </div>

            <div *ngIf="errorMessage" class="error-box">{{ errorMessage }}</div>
          </form>
        </div>

        <div class="jobs-panel">
          <div class="panel-head compact">
            <div>
              <p class="eyebrow">Live jobs</p>
              <h2>Recent activity</h2>
            </div>
            <a routerLink="/dataflow-hub/jobs" class="ghost-link">All jobs</a>
          </div>

          <div class="stat-grid">
            <div class="stat"><span>{{ totalJobs }}</span><small>All jobs</small></div>
            <div class="stat"><span>{{ activeCount }}</span><small>Active</small></div>
            <div class="stat"><span>{{ countStatus('completed') }}</span><small>Done</small></div>
            <div class="stat"><span>{{ countStatus('failed') }}</span><small>Failed</small></div>
          </div>

          <p class="muted stat-note" *ngIf="totalJobs > jobs.length">Active, done and failed count the {{ jobs.length }} newest jobs.</p>

          <div class="job-list" *ngIf="jobs.length > 0; else emptyJobs">
            <a class="job-row" *ngFor="let job of jobs" [routerLink]="['/dataflow-hub/jobs', job.id]">
              <span class="file-name">{{ job.file_name }}</span>
              <span class="badge" [ngClass]="job.status">{{ job.status }}</span>
              <span class="progress"><span [style.width.%]="job.progress"></span></span>
              @if (job.status === 'failed' && job.error_message) {
                <span class="rows failed-reason">{{ job.error_message }}</span>
              } @else if (job.status === 'completed') {
                <span class="rows">{{ job.valid_rows ?? 0 }} valid / {{ job.invalid_rows ?? 0 }} invalid</span>
              } @else {
                <span class="rows">{{ job.progress }}%</span>
              }
            </a>
          </div>
          <ng-template #emptyJobs>
            <div class="empty-state">No jobs yet. Upload the sample CSV to see the pipeline run.</div>
          </ng-template>
        </div>
      </section>
    </div>
  `,
  styles: [`
    .dfh-page { display: flex; flex-direction: column; gap: 1rem; }
    .top-grid, .workbench {
      display: grid;
      grid-template-columns: minmax(0, 1.1fr) minmax(340px, 0.9fr);
      gap: 1rem;
    }
    .problem-panel, .health-panel, .upload-panel, .jobs-panel {
      background: var(--bg-surface);
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 1rem;
    }
    h1, h2 { margin: 0; color: var(--text-heading); letter-spacing: 0; }
    h1 { font-size: 1.8rem; }
    h2 { font-size: 1.05rem; }
    .eyebrow {
      margin: 0 0 0.25rem;
      font-size: 0.72rem;
      text-transform: uppercase;
      letter-spacing: 0.08em;
      color: var(--text-muted);
      font-weight: 700;
    }
    .lede { max-width: 68ch; color: var(--text-secondary); line-height: 1.55; margin: 0.55rem 0 1rem; }
    .flow-strip { display: flex; flex-wrap: wrap; gap: 0.4rem; }
    .flow-strip span {
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      border-radius: 6px;
      padding: 0.35rem 0.55rem;
      font-size: 0.78rem;
      color: var(--text-primary);
    }
    .panel-head { display: flex; align-items: center; justify-content: space-between; gap: 1rem; margin-bottom: 0.8rem; }
    .panel-head.compact { margin-bottom: 0.65rem; }
    .icon-btn, .ghost-btn, .ghost-link {
      border: 1px solid var(--border);
      background: var(--bg-subtle);
      color: var(--text-primary);
      border-radius: 6px;
      min-height: 2rem;
      padding: 0 0.7rem;
      text-decoration: none;
      cursor: pointer;
      display: inline-flex;
      align-items: center;
      justify-content: center;
    }
    .icon-btn { width: 2rem; padding: 0; font-size: 1rem; }
    .check-list { display: grid; gap: 0.45rem; }
    .check-row { display: grid; grid-template-columns: auto 88px minmax(0, 1fr); align-items: center; gap: 0.5rem; font-size: 0.84rem; }
    .dot { width: 0.55rem; height: 0.55rem; border-radius: 50%; background: var(--error-text); }
    .check-row.ok .dot { background: var(--success-text); }
    .check-name { font-weight: 700; color: var(--text-primary); text-transform: capitalize; }
    .check-message, .muted { color: var(--text-muted); font-size: 0.84rem; }
    .upload-form { display: grid; gap: 0.75rem; }
    .drop-zone {
      border: 1px dashed var(--border-strong);
      background: var(--bg-subtle);
      border-radius: 8px;
      padding: 1rem;
      min-height: 6rem;
      display: flex;
      flex-direction: column;
      justify-content: center;
      gap: 0.25rem;
      cursor: pointer;
    }
    .drop-zone.active, .drop-zone.has-file { border-color: var(--brand); background: var(--brand-light); }
    .drop-zone input { display: none; }
    .drop-title { font-weight: 700; color: var(--text-heading); overflow-wrap: anywhere; }
    .drop-meta { color: var(--text-muted); font-size: 0.84rem; }
    label span { display: block; color: var(--text-secondary); font-weight: 700; font-size: 0.8rem; margin-bottom: 0.35rem; }
    .control {
      width: 100%;
      border: 1px solid var(--border);
      background: var(--bg-surface);
      color: var(--text-primary);
      border-radius: 6px;
      padding: 0.6rem;
    }
    .code { font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 0.82rem; resize: vertical; }
    .action-row { display: flex; flex-wrap: wrap; align-items: center; gap: 0.75rem; }
    .primary-btn {
      border: 0;
      background: var(--brand);
      color: white;
      border-radius: 6px;
      padding: 0.7rem 1rem;
      font-weight: 700;
      cursor: pointer;
    }
    .primary-btn:disabled { opacity: 0.55; cursor: not-allowed; }
    .error-box { border: 1px solid var(--error-text); color: var(--error-text); background: var(--error-bg); border-radius: 6px; padding: 0.65rem; font-size: 0.85rem; }
    .stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 0.5rem; margin-bottom: 0.75rem; }
    .stat { border: 1px solid var(--border); border-radius: 6px; padding: 0.65rem; background: var(--bg-subtle); }
    .stat span { display: block; font-size: 1.2rem; font-weight: 800; color: var(--text-heading); }
    .stat small { color: var(--text-muted); }
    .stat-note { margin: -0.35rem 0 0.75rem; font-size: 0.75rem; }
    .worker-hint { margin: 0.65rem 0 0; font-size: 0.8rem; color: var(--warning-text); }
    .worker-hint code { font-size: 0.78rem; }
    .job-list { display: grid; gap: 0.5rem; max-height: 26rem; overflow: auto; }
    .job-row {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 0.45rem 0.65rem;
      color: inherit;
      text-decoration: none;
      border: 1px solid var(--border);
      border-radius: 8px;
      padding: 0.7rem;
      background: var(--bg-page);
    }
    .file-name { font-weight: 700; overflow-wrap: anywhere; color: var(--text-primary); }
    .badge {
      border-radius: 999px;
      padding: 0.18rem 0.5rem;
      font-size: 0.68rem;
      text-transform: uppercase;
      font-weight: 800;
      align-self: start;
      color: var(--text-secondary);
      background: var(--bg-subtle);
    }
    .badge.queued, .badge.generating_result { background: var(--warning-bg); color: var(--warning-text); }
    .badge.processing { background: var(--brand-light); color: var(--brand-text); }
    .badge.completed { background: var(--success-bg); color: var(--success-text); }
    .badge.failed { background: var(--error-bg); color: var(--error-text); }
    .badge.retrying { background: var(--warning-bg); color: var(--warning-text); }
    .badge.cancelled { background: var(--bg-subtle); color: var(--text-muted); }
    .progress { grid-column: 1 / -1; height: 6px; border-radius: 999px; overflow: hidden; background: var(--border); }
    .progress span { display: block; height: 100%; background: var(--brand); }
    .rows { color: var(--text-muted); font-size: 0.78rem; }
    .failed-reason { color: var(--error-text); grid-column: 1 / -1; overflow-wrap: anywhere; }
    .empty-state { border: 1px dashed var(--border-strong); border-radius: 8px; padding: 2rem; color: var(--text-muted); text-align: center; }
    @media (max-width: 980px) {
      .top-grid, .workbench { grid-template-columns: 1fr; }
      .stat-grid { grid-template-columns: repeat(2, 1fr); }
    }
  `]
})
export class DfhDashboardComponent implements OnInit, OnDestroy {
  health: DfhHealth | null = null;
  healthError = '';
  jobs: DfhJob[] = [];
  totalJobs = 0;
  selectedFile: File | null = null;
  processingType = 'validation';
  validationRules = '';
  isUploading = false;
  isDragging = false;
  errorMessage = '';

  constructor(private api: DfhApiService, private router: Router) {}

  /** While a job is still moving, refresh every few seconds (paused in background tabs). */
  private static readonly LIVE_REFRESH_MS = 2500;
  private refreshTimer: ReturnType<typeof setTimeout> | null = null;
  private destroyed = false;

  ngOnInit(): void {
    this.usePresetRules();
    void this.refresh();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
  }

  get activeCount(): number {
    return this.jobs.filter(job => !DFH_TERMINAL_STATUSES.includes(job.status)).length;
  }

  get healthChecks() {
    return Object.entries(this.health?.checks ?? {}).map(([name, check]) => ({
      name,
      ok: check.ok,
      message: check.message,
    }));
  }

  async refresh() {
    if (this.refreshTimer) clearTimeout(this.refreshTimer);
    this.refreshTimer = null;
    await Promise.all([this.loadHealth(), this.loadJobs()]);
    if (this.activeCount > 0 && !this.destroyed) {
      this.refreshTimer = setTimeout(() => {
        if (document.hidden) void this.waitUntilVisible();
        else void this.refresh();
      }, DfhDashboardComponent.LIVE_REFRESH_MS);
    }
  }

  private async waitUntilVisible() {
    const onVisible = () => {
      if (document.hidden) return;
      document.removeEventListener('visibilitychange', onVisible);
      if (!this.destroyed) void this.refresh();
    };
    document.addEventListener('visibilitychange', onVisible);
  }

  async loadHealth() {
    try {
      this.health = await this.api.checkHealth();
      this.healthError = '';
    } catch (error: any) {
      this.health = null;
      this.healthError = error?.error?.error?.message || 'DataFlowHub is unavailable through the backend proxy.';
    }
  }

  async loadJobs() {
    try {
      const result = await this.api.getJobs(8);
      this.jobs = result.data;
      this.totalJobs = result.pagination?.total ?? result.data.length;
    } catch {
      this.jobs = [];
      this.totalJobs = 0;
    }
  }

  countStatus(status: string): number {
    return this.jobs.filter(job => job.status === status).length;
  }

  usePresetRules() {
    const presets: Record<string, object> = {
      validation: {
        requiredFields: ['customer_id', 'email', 'amount'],
        emailFields: ['email'],
        numericFields: ['amount'],
      },
      dedup: {
        requiredFields: ['customer_id', 'email'],
        emailFields: ['email'],
        uniqueBy: ['email'],
      },
      transform: {
        requiredFields: ['customer_id', 'email', 'amount'],
        emailFields: ['email'],
        numericFields: ['amount'],
        transforms: {
          trim: true,
          lowercaseFields: ['email'],
          uppercaseFields: ['country'],
        },
      },
    };
    this.validationRules = JSON.stringify(presets[this.processingType], null, 2);
  }

  onDragOver(event: DragEvent) {
    event.preventDefault();
    this.isDragging = true;
  }

  onDragLeave(event: DragEvent) {
    event.preventDefault();
    this.isDragging = false;
  }

  onDrop(event: DragEvent) {
    event.preventDefault();
    this.isDragging = false;
    const file = event.dataTransfer?.files?.[0];
    if (file) this.handleFile(file);
  }

  onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files?.[0];
    if (file) this.handleFile(file);
  }

  private handleFile(file: File) {
    if (file.name.toLowerCase().endsWith('.csv') || file.type === 'text/csv' || file.type === 'application/vnd.ms-excel') {
      this.selectedFile = file;
      this.errorMessage = '';
    } else {
      this.selectedFile = null;
      this.errorMessage = 'Please select a CSV file.';
    }
  }

  async onSubmit() {
    if (!this.selectedFile) return;

    try {
      JSON.parse(this.validationRules);
    } catch {
      this.errorMessage = 'Rules JSON is invalid.';
      return;
    }

    this.isUploading = true;
    this.errorMessage = '';

    try {
      const response = await this.api.uploadJob(this.selectedFile, this.processingType, this.validationRules);
      await this.refresh();
      this.router.navigate(['/dataflow-hub/jobs', response.job.id]);
    } catch (error: any) {
      this.errorMessage = error?.error?.error?.message || error?.message || 'Failed to upload CSV.';
    } finally {
      this.isUploading = false;
    }
  }

  downloadSample() {
    const csv = [
      'customer_id,email,amount,country',
      'C-1001,ALICE@example.com,120.50,us',
      'C-1002,bob@example.com,89.00,bd',
      'C-1003,broken-email,42.10,gb',
      'C-1004,bob@example.com,33.00,bd',
      'C-1005,  nila@example.com  ,210.25,bd',
    ].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'dataflowhub-sample.csv';
    a.click();
    URL.revokeObjectURL(url);
  }
}
