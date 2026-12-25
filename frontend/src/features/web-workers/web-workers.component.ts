import { Component } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

interface RunResult {
  count: number;
  durationMs: number;
  limit: number;
  frozeUi: boolean;
}

@Component({
  selector: 'app-web-workers',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './web-workers.component.html',
  styleUrl: './web-workers.component.scss',
})
export class WebWorkersComponent {

  limit = 10_000_000;   // 10 million — heavy enough to feel it

  mainResult:   RunResult | null = null;
  workerResult: RunResult | null = null;

  mainLoading   = false;
  workerLoading = false;

  // Bouncing ball state to visually show UI freeze
  ballActive = false;
  ballPosition = 0;
  private ballTimer?: ReturnType<typeof setInterval>;

  startBall(): void {
    this.ballActive = true;
    let dir = 1;
    this.ballTimer = setInterval(() => {
      this.ballPosition += dir * 4;
      if (this.ballPosition >= 280) dir = -1;
      if (this.ballPosition <= 0)   dir = 1;
    }, 16); // ~60fps
  }

  stopBall(): void {
    this.ballActive = false;
    if (this.ballTimer) { clearInterval(this.ballTimer); this.ballTimer = undefined; }
  }

  // ── Main thread (blocks UI) ────────────────────────────────
  runOnMainThread(): void {
    this.mainLoading = true;
    this.mainResult  = null;
    // Give the browser one frame to update the loading state
    setTimeout(() => {
      const start = performance.now();
      const count = this.countPrimes(this.limit);
      const durationMs = performance.now() - start;
      this.mainResult  = { count, durationMs, limit: this.limit, frozeUi: true };
      this.mainLoading = false;
    }, 0);
  }

  private countPrimes(limit: number): number {
    const composite = new Uint8Array(limit + 1);
    for (let i = 2; i * i <= limit; i++) {
      if (!composite[i]) {
        for (let j = i * i; j <= limit; j += i) composite[j] = 1;
      }
    }
    let count = 0;
    for (let i = 2; i <= limit; i++) { if (!composite[i]) count++; }
    return count;
  }

  // ── Web Worker (non-blocking) ──────────────────────────────
  runOnWorker(): void {
    if (!window.Worker) {
      alert('Web Workers are not supported in this browser.');
      return;
    }
    this.workerLoading = true;
    this.workerResult  = null;

    const worker = new Worker(new URL('../../workers/prime.worker.ts', import.meta.url), { type: 'module' });
    worker.postMessage({ limit: this.limit });
    worker.onmessage = ({ data }: MessageEvent<{ count: number; durationMs: number; limit: number }>) => {
      this.workerResult  = { ...data, frozeUi: false };
      this.workerLoading = false;
      worker.terminate();
    };
    worker.onerror = (e) => {
      console.error('Worker error', e);
      this.workerLoading = false;
      worker.terminate();
    };
  }

  get speedupLabel(): string {
    if (!this.mainResult || !this.workerResult) return '';
    const ratio = this.workerResult.durationMs / this.mainResult.durationMs;
    return ratio.toFixed(2) + '×';
  }

  readonly workerCode = `// prime.worker.ts
function countPrimes(limit: number): number {
  const composite = new Uint8Array(limit + 1);
  for (let i = 2; i * i <= limit; i++) {
    if (!composite[i])
      for (let j = i * i; j <= limit; j += i)
        composite[j] = 1;
  }
  let count = 0;
  for (let i = 2; i <= limit; i++)
    if (!composite[i]) count++;
  return count;
}

// Receive work from main thread
addEventListener('message', ({ data }) => {
  const start = performance.now();
  const count = countPrimes(data.limit);
  const durationMs = performance.now() - start;
  // Send result back — non-blocking
  postMessage({ count, durationMs });
});`;

  readonly mainCode = `// ❌ Blocks the event loop — UI freezes
function runOnMainThread() {
  const count = countPrimes(10_000_000); // ← call stack blocked
  updateUI(count);                        //   nothing renders until here
}

// ✅ Offload to a Web Worker
function runOnWorker() {
  const worker = new Worker('./prime.worker.ts', { type: 'module' });
  worker.postMessage({ limit: 10_000_000 });
  worker.onmessage = ({ data }) => {
    updateUI(data.count);   // UI stays live while worker runs
    worker.terminate();
  };
}`;
}
