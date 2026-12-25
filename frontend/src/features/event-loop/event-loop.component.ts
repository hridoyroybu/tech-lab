import { Component, OnDestroy } from '@angular/core';
import { PlainIntroComponent } from '../../shared/components/plain-intro/plain-intro.component';
import { CommonModule } from '@angular/common';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';

interface LoopStep {
  lineIndex: number;        // 0-based line to highlight in code (-1 = none)
  desc: string;
  phase: 'sync' | 'webapi' | 'microtask' | 'macrotask' | 'done';
  callStack: string[];      // bottom → top
  webApis: string[];
  microtaskQueue: string[];
  taskQueue: string[];      // macrotasks
  consoleLog: string[];     // accumulated output
}

interface ELExample {
  id: string;
  title: string;
  subtitle: string;
  codeLines: string[];
  steps: LoopStep[];
  keyInsight: string;
}

@Component({
  selector: 'app-event-loop',
  standalone: true,
  imports: [CommonModule, PageHeaderComponent, PlainIntroComponent],
  templateUrl: './event-loop.component.html',
  styleUrl: './event-loop.component.scss',
})
export class EventLoopComponent implements OnDestroy {

  readonly examples: ELExample[] = [

    // ── Example 1: setTimeout(0) ──────────────────────────────
    {
      id: 'settimeout',
      title: 'setTimeout(0)',
      subtitle: 'Why async callbacks run after sync code — even with 0 ms',
      codeLines: [
        "console.log('start');",
        '',
        'setTimeout(() => {',
        "  console.log('timeout');",
        '}, 0);',
        '',
        "console.log('end');",
      ],
      keyInsight: 'Even a 0 ms delay means the callback goes through the Task Queue. It can never run before the current call stack finishes — that\'s the event loop guarantee.',
      steps: [
        {
          lineIndex: -1, phase: 'sync',
          desc: 'Script starts. The JS engine creates a global execution context and pushes main() onto the Call Stack.',
          callStack: ['main()'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: [],
        },
        {
          lineIndex: 0, phase: 'sync',
          desc: "console.log('start') is called synchronously. It executes and pops immediately.",
          callStack: ['main()', "console.log('start')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start'],
        },
        {
          lineIndex: 2, phase: 'webapi',
          desc: "setTimeout is called. It hands the callback + the 0 ms timer to the browser's Web API environment and returns immediately — no blocking.",
          callStack: ['main()', 'setTimeout(cb, 0)'], webApis: ['⏱ Timer (0 ms) → callback'], microtaskQueue: [], taskQueue: [], consoleLog: ['start'],
        },
        {
          lineIndex: 2, phase: 'webapi',
          desc: 'setTimeout pops. The timer runs in the background. The call stack moves on.',
          callStack: ['main()'], webApis: ['⏱ Timer (0 ms) → callback'], microtaskQueue: [], taskQueue: [], consoleLog: ['start'],
        },
        {
          lineIndex: 2, phase: 'macrotask',
          desc: '0 ms elapses. The Web API moves the callback to the Task Queue (macrotask queue). It must wait for an empty call stack.',
          callStack: ['main()'], webApis: [], microtaskQueue: [], taskQueue: ['callback → console.log("timeout")'], consoleLog: ['start'],
        },
        {
          lineIndex: 6, phase: 'sync',
          desc: "console.log('end') runs synchronously while the callback is stuck in the queue.",
          callStack: ['main()', "console.log('end')"], webApis: [], microtaskQueue: [], taskQueue: ['callback → console.log("timeout")'], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: -1, phase: 'sync',
          desc: 'main() finishes and pops. The Call Stack is now empty.',
          callStack: [], webApis: [], microtaskQueue: [], taskQueue: ['callback → console.log("timeout")'], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: 3, phase: 'macrotask',
          desc: 'Call stack empty → Event Loop checks the Microtask Queue (empty) → picks callback from Task Queue and pushes it.',
          callStack: ['callback'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: 3, phase: 'macrotask',
          desc: "console.log('timeout') runs inside the callback.",
          callStack: ['callback', "console.log('timeout')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start', 'end', 'timeout'],
        },
        {
          lineIndex: -1, phase: 'done',
          desc: "✅ Done. Output: start → end → timeout. 'timeout' is last because async callbacks always wait for the call stack to clear.",
          callStack: [], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start', 'end', 'timeout'],
        },
      ],
    },

    // ── Example 2: Microtask vs Macrotask ─────────────────────
    {
      id: 'microtask',
      title: 'Promise vs setTimeout',
      subtitle: 'Microtasks (Promises) drain before macrotasks (setTimeout)',
      codeLines: [
        "console.log('start');",
        '',
        'setTimeout(() => {',
        "  console.log('timeout');",
        '}, 0);',
        '',
        'Promise.resolve()',
        "  .then(() => console.log('microtask'));",
        '',
        "console.log('end');",
      ],
      keyInsight: 'The Microtask Queue (Promises, queueMicrotask) is always fully drained before the Event Loop picks the next macrotask. One macrotask → drain all microtasks → next macrotask.',
      steps: [
        {
          lineIndex: -1, phase: 'sync',
          desc: 'Script starts. main() is pushed to the Call Stack.',
          callStack: ['main()'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: [],
        },
        {
          lineIndex: 0, phase: 'sync',
          desc: "console.log('start') executes synchronously.",
          callStack: ['main()', "console.log('start')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start'],
        },
        {
          lineIndex: 2, phase: 'webapi',
          desc: 'setTimeout sends callback to the Web API timer. It will move to the Task Queue (macrotask) once the timer fires.',
          callStack: ['main()', 'setTimeout(cb, 0)'], webApis: ['⏱ Timer (0 ms) → timeout cb'], microtaskQueue: [], taskQueue: [], consoleLog: ['start'],
        },
        {
          lineIndex: 2, phase: 'macrotask',
          desc: 'Timer fires. The timeout callback moves to the Task Queue. Back to the call stack.',
          callStack: ['main()'], webApis: [], microtaskQueue: [], taskQueue: ['timeout cb'], consoleLog: ['start'],
        },
        {
          lineIndex: 6, phase: 'microtask',
          desc: 'Promise.resolve() creates an already-resolved promise. .then(cb) queues the callback directly in the Microtask Queue.',
          callStack: ['main()', 'Promise.resolve().then(cb)'], webApis: [], microtaskQueue: ['microtask cb'], taskQueue: ['timeout cb'], consoleLog: ['start'],
        },
        {
          lineIndex: 9, phase: 'sync',
          desc: "console.log('end') executes. Both queues are still waiting.",
          callStack: ['main()', "console.log('end')"], webApis: [], microtaskQueue: ['microtask cb'], taskQueue: ['timeout cb'], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: -1, phase: 'sync',
          desc: 'main() pops. Call Stack is now empty. The Event Loop takes over.',
          callStack: [], webApis: [], microtaskQueue: ['microtask cb'], taskQueue: ['timeout cb'], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: 7, phase: 'microtask',
          desc: '⚡ Microtask Queue is checked FIRST. microtask cb is pushed to the call stack.',
          callStack: ['microtask cb'], webApis: [], microtaskQueue: [], taskQueue: ['timeout cb'], consoleLog: ['start', 'end'],
        },
        {
          lineIndex: 7, phase: 'microtask',
          desc: "console.log('microtask') runs. Microtask queue is now empty.",
          callStack: ['microtask cb', "console.log('microtask')"], webApis: [], microtaskQueue: [], taskQueue: ['timeout cb'], consoleLog: ['start', 'end', 'microtask'],
        },
        {
          lineIndex: 3, phase: 'macrotask',
          desc: 'Microtask Queue fully drained. Now the Event Loop picks from the Task Queue: timeout cb runs.',
          callStack: ['timeout cb', "console.log('timeout')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start', 'end', 'microtask', 'timeout'],
        },
        {
          lineIndex: -1, phase: 'done',
          desc: '✅ Done. Output: start → end → microtask → timeout. A callback from an already-resolved Promise always runs before a setTimeout(0) queued in the same turn, because microtasks drain first. (A Promise that resolves later, e.g. after a network call, can of course finish after the timer.)',
          callStack: [], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['start', 'end', 'microtask', 'timeout'],
        },
      ],
    },

    // ── Example 3: async / await ──────────────────────────────
    {
      id: 'asyncawait',
      title: 'async / await',
      subtitle: 'await is syntactic sugar over Promise.then — it pauses the function, not the thread',
      codeLines: [
        'async function fetchData() {',
        "  console.log('fetching…');",
        '  const data = await fakeApi();  // suspends here',
        "  console.log('data:', data);",
        '}',
        '',
        "console.log('before');",
        'fetchData();',
        "console.log('after');",
      ],
      keyInsight: 'await suspends the async function (not the whole thread) and schedules the rest as a microtask. The call stack is free to continue — that\'s why "after" prints before "data".',
      steps: [
        {
          lineIndex: -1, phase: 'sync',
          desc: 'Script starts. main() is on the Call Stack.',
          callStack: ['main()'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: [],
        },
        {
          lineIndex: 6, phase: 'sync',
          desc: "console.log('before') executes synchronously.",
          callStack: ['main()', "console.log('before')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before'],
        },
        {
          lineIndex: 7, phase: 'sync',
          desc: 'fetchData() is called and pushed to the Call Stack. Execution enters the async function.',
          callStack: ['main()', 'fetchData()'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before'],
        },
        {
          lineIndex: 1, phase: 'sync',
          desc: "console.log('fetching…') runs synchronously inside fetchData.",
          callStack: ['main()', 'fetchData()', "console.log('fetching…')"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…'],
        },
        {
          lineIndex: 2, phase: 'webapi',
          desc: 'await fakeApi() is hit. fakeApi() starts (e.g. a network call handled by Web APIs). fetchData() suspends and returns a pending Promise to its caller.',
          callStack: ['main()'], webApis: ['🌐 fakeApi() pending…'], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…'],
        },
        {
          lineIndex: 8, phase: 'sync',
          desc: "Back in main(): console.log('after') runs immediately — await did not block the thread.",
          callStack: ['main()', "console.log('after')"], webApis: ['🌐 fakeApi() pending…'], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…', 'after'],
        },
        {
          lineIndex: -1, phase: 'sync',
          desc: 'main() finishes. Call Stack is empty. fakeApi() resolves in the Web API.',
          callStack: [], webApis: [], microtaskQueue: ['fetchData() continuation'], taskQueue: [], consoleLog: ['before', 'fetching…', 'after'],
        },
        {
          lineIndex: 3, phase: 'microtask',
          desc: 'The resolved value is available. The continuation of fetchData() (the code after await) is queued as a microtask.',
          callStack: ['fetchData() (resumed)'], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…', 'after'],
        },
        {
          lineIndex: 3, phase: 'microtask',
          desc: "console.log('data:', data) runs. The awaited value is now available as a local variable.",
          callStack: ['fetchData() (resumed)', "console.log('data:', data)"], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…', 'after', 'data: { id: 1 }'],
        },
        {
          lineIndex: -1, phase: 'done',
          desc: '✅ Done. Output: before → fetching… → after → data. await yields control back, then resumes as a microtask once the Promise settles.',
          callStack: [], webApis: [], microtaskQueue: [], taskQueue: [], consoleLog: ['before', 'fetching…', 'after', 'data: { id: 1 }'],
        },
      ],
    },
  ];

  selectedExId = 'settimeout';
  stepIndex = 0;
  isPlaying = false;
  private playTimer: ReturnType<typeof setInterval> | null = null;

  get selectedEx(): ELExample {
    return this.examples.find(e => e.id === this.selectedExId)!;
  }

  get currentStep(): LoopStep {
    return this.selectedEx.steps[this.stepIndex];
  }

  get totalSteps(): number {
    return this.selectedEx.steps.length;
  }

  get progress(): number {
    return (this.stepIndex / (this.totalSteps - 1)) * 100;
  }

  selectExample(id: string): void {
    this.selectedExId = id;
    this.stepIndex = 0;
    this.pause();
  }

  next(): void {
    if (this.stepIndex < this.totalSteps - 1) this.stepIndex++;
    else this.pause();
  }

  prev(): void {
    if (this.stepIndex > 0) this.stepIndex--;
  }

  reset(): void {
    this.stepIndex = 0;
    this.pause();
  }

  togglePlay(): void {
    if (this.isPlaying) { this.pause(); return; }
    this.isPlaying = true;
    this.playTimer = setInterval(() => {
      if (this.stepIndex < this.totalSteps - 1) {
        this.stepIndex++;
      } else {
        this.pause();
      }
    }, 1400);
  }

  private pause(): void {
    this.isPlaying = false;
    if (this.playTimer) { clearInterval(this.playTimer); this.playTimer = null; }
  }

  ngOnDestroy(): void { this.pause(); }

  phaseLabel(phase: LoopStep['phase']): string {
    return { sync: 'Synchronous', webapi: 'Web API', microtask: 'Microtask', macrotask: 'Macrotask', done: 'Complete' }[phase];
  }

  phaseColor(phase: LoopStep['phase']): string {
    return { sync: '#3b82f6', webapi: '#8b5cf6', microtask: '#10b981', macrotask: '#f59e0b', done: '#6b7280' }[phase];
  }
}
