import { Component, signal, OnDestroy, NgZone } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

type TabId = 'listeners' | 'detached' | 'closures' | 'timers';

@Component({
  selector: 'app-memory-leaks',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './memory-leaks.component.html',
  styleUrl: './memory-leaks.component.scss',
})
export class MemoryLeaksComponent implements OnDestroy {

  // ── Tab ────────────────────────────────────────────────────────
  activeTab = signal<TabId>('listeners');

  // ── Heap monitor ───────────────────────────────────────────────
  memorySupported = signal(typeof (performance as any).memory !== 'undefined');
  heapMB          = signal<number>(0);
  heapHistory     = signal<number[]>([]);

  private heapInterval: any;

  // ── Leak 1: Event Listeners ────────────────────────────────────
  listenerCount   = signal(0);
  listenerLeaking = signal(false);
  private listenerInterval: any;

  // ── Leak 2: Detached DOM ───────────────────────────────────────
  detachedCount   = signal(0);
  detachedLeaking = signal(false);
  private detachedNodes: HTMLElement[] = [];
  private leakInterval: any;

  // ── Leak 3: Unbounded Closure ──────────────────────────────────
  closureArraySize = signal(0);
  closureLeaking   = signal(false);
  private closureInterval: any;
  private leakedArray: number[] = [];

  // ── Leak 4: Forgotten Timers ───────────────────────────────────
  timerCount   = signal(0);
  timerLeaking = signal(false);
  private forgottenTimers: any[] = [];
  private timerSpawnInterval: any;

  constructor(private zone: NgZone) {
    this.startHeapMonitor();
  }

  // ── Heap monitor ───────────────────────────────────────────────
  /**
   * Samples performance.memory every 500ms (outside Angular's zone to avoid
   * triggering change detection on each tick) and pushes into a rolling
   * 30-sample history for the sparkline.
   */
  private startHeapMonitor(): void {
    this.zone.runOutsideAngular(() => {
      this.heapInterval = setInterval(() => {
        try {
          const mem = (performance as any).memory;
          if (mem) {
            const mb = mem.usedJSHeapSize / 1048576;
            this.zone.run(() => {
              this.heapMB.set(mb);
              this.heapHistory.update(h => {
                const next = [...h, mb];
                return next.length > 30 ? next.slice(next.length - 30) : next;
              });
            });
          }
        } catch { /* ignore */ }
      }, 500);
    });
  }

  /** Build SVG polyline points string from heapHistory */
  get sparklinePoints(): string {
    const hist = this.heapHistory();
    if (hist.length < 2) return '';
    const maxVal = Math.max(...hist, 1);
    return hist
      .map((v, i) => {
        const x = (i / 29) * 200;
        const y = 40 - (v / maxVal) * 35;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }

  /** True when the last 5 readings show rapid growth (>10% increase) */
  get heapGrowing(): boolean {
    const h = this.heapHistory();
    if (h.length < 5) return false;
    const tail = h.slice(-5);
    return tail[tail.length - 1] > tail[0] * 1.1;
  }

  // ── Tab switching ──────────────────────────────────────────────
  setTab(tab: TabId): void {
    this.activeTab.set(tab);
  }

  // ══════════════════════════════════════════════════════════════
  // Leak 1 — Event Listeners
  // ══════════════════════════════════════════════════════════════
  startListenerLeak(): void {
    if (this.listenerLeaking()) return;
    this.listenerLeaking.set(true);
    this.listenerInterval = setInterval(() => {
      // Anonymous function — no reference to remove later
      document.addEventListener('mousemove', () => {});
      this.listenerCount.update(n => n + 1);
    }, 100);
  }

  stopListenerLeak(): void {
    clearInterval(this.listenerInterval);
    this.listenerInterval = null;
    this.listenerLeaking.set(false);
    // The accumulated anonymous listeners CANNOT be removed — no reference
  }

  resetListenerDemo(): void {
    window.location.reload();
  }

  // ══════════════════════════════════════════════════════════════
  // Leak 2 — Detached DOM
  // ══════════════════════════════════════════════════════════════
  startDetachedLeak(): void {
    if (this.detachedLeaking()) return;
    this.detachedLeaking.set(true);
    let i = 0;
    this.leakInterval = setInterval(() => {
      const div = document.createElement('div');
      div.textContent = 'Node ' + i++;
      document.body.appendChild(div);
      div.remove();               // removed from DOM…
      this.detachedNodes.push(div); // …but JS still holds it!
      this.detachedCount.update(n => n + 1);
    }, 200);
  }

  stopDetachedLeak(): void {
    clearInterval(this.leakInterval);
    this.leakInterval = null;
    this.detachedLeaking.set(false);
  }

  fixDetachedLeak(): void {
    this.detachedNodes = [];      // release all references — GC can now collect them
    this.detachedCount.set(0);
  }

  // ══════════════════════════════════════════════════════════════
  // Leak 3 — Unbounded Closure
  // ══════════════════════════════════════════════════════════════
  startClosureLeak(): void {
    if (this.closureLeaking()) return;
    this.closureLeaking.set(true);
    // The interval callback captures `leakedArray` which grows unbounded
    this.closureInterval = setInterval(() => {
      for (let i = 0; i < 100; i++) {
        this.leakedArray.push(Math.random());
      }
      this.closureArraySize.set(this.leakedArray.length);
    }, 50);
  }

  stopClosureLeak(): void {
    clearInterval(this.closureInterval);
    this.closureInterval = null;
    this.closureLeaking.set(false);
    // leakedArray still holds all the data — the closure captured it
  }

  fixClosureLeak(): void {
    this.leakedArray.length = 0;  // release all items — GC can now collect them
    this.closureArraySize.set(0);
  }

  // ══════════════════════════════════════════════════════════════
  // Leak 4 — Forgotten Timers
  // ══════════════════════════════════════════════════════════════
  startTimerLeak(): void {
    if (this.timerLeaking()) return;
    this.timerLeaking.set(true);
    // Every 500ms, spawn a NEW setInterval that is never stored for clearing
    this.timerSpawnInterval = setInterval(() => {
      const id = setInterval(() => {
        // Each forgotten timer does trivial work but occupies memory & CPU
        void (0 + 1);
      }, 1000);
      this.forgottenTimers.push(id);
      this.timerCount.update(n => n + 1);
    }, 500);
  }

  stopTimerLeak(): void {
    clearInterval(this.timerSpawnInterval);
    this.timerSpawnInterval = null;
    this.timerLeaking.set(false);
    // The N forgotten intervals are still running — only fixTimerLeak() clears them
  }

  fixTimerLeak(): void {
    this.forgottenTimers.forEach(id => clearInterval(id));
    this.forgottenTimers = [];
    this.timerCount.set(0);
  }

  // ══════════════════════════════════════════════════════════════
  // Cleanup
  // ══════════════════════════════════════════════════════════════
  /** Clears every interval the demo could have spawned — including the "forgotten" timers. */
  ngOnDestroy(): void {
    clearInterval(this.heapInterval);
    clearInterval(this.listenerInterval);
    clearInterval(this.leakInterval);
    clearInterval(this.closureInterval);
    clearInterval(this.timerSpawnInterval);
    // Clean up forgotten timers too (we know about them, even though the demo doesn't)
    this.forgottenTimers.forEach(id => clearInterval(id));
  }

  // ── Code snippets (readonly) ───────────────────────────────────

  readonly listenerLeakCode = `// ❌ Anonymous function — no reference to remove later
window.addEventListener('resize', () => {
  updateLayout();
});
// Called 1000x = 1000 listeners accumulate`;

  readonly listenerFixCode = `// ✅ Named function — can be removed
const handler = () => updateLayout();
window.addEventListener('resize', handler);
// When done:
window.removeEventListener('resize', handler);`;

  readonly detachedLeakCode = `// ❌ JS holds reference → node can't be GC'd
const refs = [];
const node = document.createElement('div');
document.body.appendChild(node);
node.remove(); // removed from DOM...
refs.push(node); // ...but JS still holds it!`;

  readonly detachedFixCode = `// ✅ Release the reference
refs.length = 0; // GC can now collect detached nodes`;

  readonly closureLeakCode = `// ❌ Interval closure captures growing array
const bigData = [];
setInterval(() => {
  bigData.push(...newItems()); // grows forever
  render(bigData);
}, 100);`;

  readonly closureFixCode = `// ✅ Limit size or clear on stop
setInterval(() => {
  bigData.push(...newItems());
  if (bigData.length > MAX)
    bigData.splice(0, bigData.length - MAX);
  render(bigData);
}, 100);`;

  readonly timerLeakCode = `// ❌ IDs not stored — can never be cleared
function startWork() {
  setInterval(doWork, 1000); // leak!
}
startWork(); startWork(); startWork(); // 3 intervals!`;

  readonly timerFixCode = `// ✅ Store ID and clear on cleanup
let timerId: ReturnType<typeof setInterval>;
function startWork() {
  clearInterval(timerId); // cancel any existing
  timerId = setInterval(doWork, 1000);
}
// On component destroy:
clearInterval(timerId);`;
}
