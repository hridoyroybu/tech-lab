import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { DfhApiService, DfhJob } from '../services/dfh-api.service';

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
        <span class="badge status-badge" [ngClass]="job.status">{{ job.status }}</span>
      </div>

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

        <div class="progress-section" *ngIf="job.status === 'processing' || job.status === 'generating_result'">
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
            </div>
          </div>
          <ng-template #noFiles>
            <p class="muted">Output files appear after the worker completes the job.</p>
          </ng-template>
        </section>
      </div>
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
    .file-row { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; gap: 0.6rem; align-items: center; border: 1px solid var(--border); border-radius: 6px; padding: 0.6rem; }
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
export class DfhJobDetailComponent implements OnInit {
  job: DfhJob | null = null;

  constructor(private api: DfhApiService, private route: ActivatedRoute) {}

  ngOnInit() {
    this.route.paramMap.subscribe(params => {
      const id = params.get('id');
      if (id) {
        this.loadJob(id);
      }
    });
  }

  async loadJob(id: string) {
    try {
      this.job = await this.api.getJobById(id);
    } catch (err) {
      console.error('Failed to load job', err);
    }
  }
}
