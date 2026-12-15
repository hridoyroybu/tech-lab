import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { DfhApiService } from '../services/dfh-api.service';

@Component({
  selector: 'app-dfh-job-list',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="job-list-container">
      <div class="header-row">
        <h2>Jobs</h2>
        <a routerLink="/dataflow-hub" class="btn btn-primary">New Job</a>
      </div>

      <div class="table-container" *ngIf="jobs.length > 0; else noJobs">
        <table class="jobs-table">
          <thead>
            <tr>
              <th>File Name</th>
              <th>Type</th>
              <th>Status</th>
              <th>Progress</th>
              <th>Created</th>
              <th>Actions</th>
            </tr>
          </thead>
          <tbody>
            <tr *ngFor="let job of jobs">
              <td>{{ job.file_name }}</td>
              <td><span class="badge type-badge">{{ job.processing_type }}</span></td>
              <td><span class="badge status-badge" [ngClass]="job.status">{{ job.status }}</span></td>
              <td>
                <div class="progress-bar">
                  <div class="progress-fill" [style.width]="job.progress + '%'"></div>
                </div>
              </td>
              <td class="date-col">{{ job.created_at | date:'short' }}</td>
              <td>
                <a [routerLink]="['/dataflow-hub/jobs', job.id]" class="action-link">View Details</a>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      
      <ng-template #noJobs>
        <div class="empty-state">
          <p>No jobs found.</p>
          <a routerLink="/dataflow-hub" class="btn btn-secondary">Upload your first CSV</a>
        </div>
      </ng-template>
    </div>
  `,
  styles: [`
    .header-row { display: flex; justify-content: space-between; align-items: center; margin-bottom: 1.5rem; }
    h2 { margin: 0; font-weight: 600; color: var(--text-heading); }
    
    .btn { padding: 0.5rem 1rem; border-radius: var(--radius-sm); text-decoration: none; font-weight: 500; transition: all 0.2s; border: none; cursor: pointer; }
    .btn-primary { background: var(--brand); color: white; }
    .btn-primary:hover { background: var(--brand-dark); }
    .btn-secondary { background: var(--bg-subtle); color: var(--text-primary); border: 1px solid var(--border); display: inline-block; margin-top: 1rem; }
    .btn-secondary:hover { background: var(--border); }
    
    .table-container { background: var(--bg-surface); border-radius: var(--radius-md); border: 1px solid var(--border); overflow: hidden; box-shadow: 0 1px 3px rgba(0,0,0,0.05); }
    .jobs-table { width: 100%; border-collapse: collapse; text-align: left; }
    .jobs-table th { padding: 1rem; background: var(--bg-subtle); font-weight: 600; color: var(--text-secondary); font-size: 0.875rem; border-bottom: 1px solid var(--border); }
    .jobs-table td { padding: 1rem; border-bottom: 1px solid var(--border); vertical-align: middle; color: var(--text-primary); }
    .jobs-table tr:last-child td { border-bottom: none; }
    .jobs-table tbody tr:hover { background: var(--bg-page); }
    
    .badge { padding: 0.25rem 0.5rem; border-radius: 4px; font-size: 0.75rem; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px; }
    .type-badge { background: var(--bg-subtle); color: var(--text-secondary); border: 1px solid var(--border); }
    .status-badge.uploaded { background: var(--bg-subtle); color: var(--text-secondary); }
    .status-badge.queued { background: var(--warning-bg); color: var(--warning-text); }
    .status-badge.generating_result { background: var(--warning-bg); color: var(--warning-text); }
    .status-badge.processing { background: var(--brand-light); color: var(--brand-text); }
    .status-badge.completed { background: var(--success-bg); color: var(--success-text); }
    .status-badge.failed { background: var(--error-bg); color: var(--error-text); }
    .status-badge.retrying { background: var(--warning-bg); color: var(--warning-text); }
    .status-badge.cancelled { background: var(--bg-subtle); color: var(--text-muted); }
    
    .progress-bar { width: 100px; height: 6px; background: var(--border); border-radius: 3px; overflow: hidden; }
    .progress-fill { height: 100%; background: var(--brand); transition: width 0.3s; }
    
    .date-col { color: var(--text-muted); font-size: 0.875rem; }
    .action-link { color: var(--text-link); text-decoration: none; font-size: 0.875rem; font-weight: 500; }
    .action-link:hover { text-decoration: underline; }
    
    .empty-state { text-align: center; padding: 4rem 2rem; background: var(--bg-surface); border-radius: var(--radius-md); border: 1px dashed var(--border-strong); color: var(--text-muted); }
  `]
})
export class DfhJobListComponent implements OnInit {
  jobs: any[] = [];

  constructor(private api: DfhApiService) {}

  ngOnInit() {
    this.loadJobs();
  }

  async loadJobs() {
    try {
      const result = await this.api.getJobs();
      this.jobs = result.data;
    } catch (err) {
      console.error('Failed to load jobs', err);
    }
  }
}
