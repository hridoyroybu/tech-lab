import { Component, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface QueueStats {
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

interface JobEntry {
  id: string;
  name: string;
  state: 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';
  attemptsMade: number;
  timestamp: number;
  processedOn?: number;
  finishedOn?: number;
  returnValue?: any;
  failedReason?: string;
  data?: any;
  delay?: number;
  priority?: number;
}

type ActiveTab = 'dashboard' | 'producer' | 'jobs';

@Component({
  selector: 'app-message-queues',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent],
  templateUrl: './message-queues.component.html',
  styleUrl: './message-queues.component.scss',
})
export class MessageQueuesComponent implements OnInit, OnDestroy {
  activeTab = signal<ActiveTab>('dashboard');
  stats = signal<QueueStats>({ waiting: 0, active: 0, completed: 0, failed: 0, delayed: 0 });
  jobs = signal<JobEntry[]>([]);
  adding = signal(false);
  lastAdded = signal<{ jobId: string; name: string } | null>(null);
  pollingActive = signal(false);
  selectedJobType = signal<string>('email');

  readonly jobTypes = [
    { type: 'email',        label: '📧 Send Email',      desc: 'Simulate sending a transactional email. ~1.5–2.5s.',           color: '#3b82f6' },
    { type: 'report',       label: '📊 Generate Report',  desc: 'Heavy PDF generation. ~3–5s.',                               color: '#8b5cf6' },
    { type: 'image-resize', label: '🖼️ Resize Image',    desc: 'Image processing pipeline. ~0.8–1.8s.',                      color: '#06b6d4' },
    { type: 'fail-once',    label: '⚠️ Fail → Retry',    desc: 'Fails once, succeeds on retry. Shows backoff.',               color: '#f59e0b' },
    { type: 'always-fail',  label: '💀 Always Fail',      desc: 'Always throws. Exhausts retries → dead letter.',              color: '#ef4444' },
  ];

  expandedResults = new Set<string>();

  private pollInterval: any;

  constructor(private http: HttpClient) {}

  /** Initial fetch of stats/jobs then start the 1.5s polling loop. */
  ngOnInit(): void {
    this.loadStats();
    this.loadJobs();
    this.startPolling();
  }

  /** Stop polling so the interval doesn't leak after navigation. */
  ngOnDestroy(): void {
    this.stopPolling();
  }

  private api(path: string): string {
    return `${environment.apiBaseUrl}/api/mq${path}`;
  }

  /** Polls stats + job list every 1.5s so the dashboard reflects worker progress in near real time. */
  startPolling(): void {
    if (this.pollInterval) return;
    this.pollInterval = setInterval(() => {
      this.loadStats();
      this.loadJobs();
    }, 1500);
    this.pollingActive.set(true);
  }

  stopPolling(): void {
    clearInterval(this.pollInterval);
    this.pollInterval = null;
    this.pollingActive.set(false);
  }

  togglePolling(): void {
    if (this.pollingActive()) {
      this.stopPolling();
    } else {
      this.startPolling();
    }
  }

  loadStats(): void {
    this.http.get<QueueStats>(this.api('/stats')).subscribe({
      next: s => this.stats.set(s),
      error: () => {},
    });
  }

  loadJobs(): void {
    this.http.get<JobEntry[]>(this.api('/jobs')).subscribe({
      next: j => this.jobs.set(j),
      error: () => {},
    });
  }

  /** Enqueues a job of the selected type, then switches to the jobs tab to watch it run. */
  addJob(): void {
    this.adding.set(true);
    this.lastAdded.set(null);
    this.http.post<{ jobId: string; name: string; addedAt: string }>(
      this.api('/add'),
      { type: this.selectedJobType() },
    ).subscribe({
      next: r => {
        this.adding.set(false);
        this.lastAdded.set({ jobId: r.jobId, name: r.name });
        this.activeTab.set('jobs');
        this.loadStats();
        this.loadJobs();
      },
      error: () => {
        this.adding.set(false);
      },
    });
  }

  retryJob(id: string): void {
    this.http.post(this.api(`/jobs/${id}/retry`), {}).subscribe({
      next: () => {
        this.loadStats();
        this.loadJobs();
      },
      error: () => {},
    });
  }

  clearQueue(): void {
    this.http.delete(this.api('/jobs/clear')).subscribe({
      next: () => {
        this.loadStats();
        this.loadJobs();
      },
      error: () => {},
    });
  }

  /** Formats job duration: total time for finished jobs, in-flight elapsed for active ones. */
  getDuration(job: JobEntry): string {
    if (job.processedOn && job.finishedOn) {
      return `${job.finishedOn - job.processedOn}ms`;
    }
    if (job.processedOn) {
      return `${Date.now() - job.processedOn}ms (running)`;
    }
    return '—';
  }

  /** Coarse relative-time formatter (just now / Ns ago / Nm ago) for queue timestamps. */
  timeAgo(ts: number): string {
    const diff = Date.now() - ts;
    if (diff < 5000) return 'just now';
    if (diff < 60000) return `${Math.floor(diff / 1000)}s ago`;
    return `${Math.floor(diff / 60000)}m ago`;
  }

  formatResult(value: any): string {
    if (!value) return '';
    try {
      return JSON.stringify(value, null, 2);
    } catch {
      return String(value);
    }
  }

  toggleResult(id: string): void {
    if (this.expandedResults.has(id)) {
      this.expandedResults.delete(id);
    } else {
      this.expandedResults.add(id);
    }
  }

  isResultExpanded(id: string): boolean {
    return this.expandedResults.has(id);
  }

  setTab(tab: ActiveTab): void {
    this.activeTab.set(tab);
  }

  selectJobType(type: string): void {
    this.selectedJobType.set(type);
  }

  getJobTypeInfo(name: string) {
    return this.jobTypes.find(j => j.type === name);
  }

  statTotal = computed(() => {
    const s = this.stats();
    return s.waiting + s.active + s.completed + s.failed + s.delayed;
  });

  hasActiveJobs = computed(() => this.stats().active > 0);
}
