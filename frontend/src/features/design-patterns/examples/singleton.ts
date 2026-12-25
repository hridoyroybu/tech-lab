// One printer in the office, so there must be one queue.
export class PrinterQueue {
  private static one: PrinterQueue | null = null;
  private readonly jobs: string[] = [];

  private constructor() {}                    // nobody else can say "new"

  static get(): PrinterQueue {
    return (PrinterQueue.one ??= new PrinterQueue());
  }

  add(job: string): void { this.jobs.push(job); }
  printNext(): string | undefined { return this.jobs.shift(); }
  get waiting(): readonly string[] { return this.jobs; }
}

// Today you usually let the framework do this. An ordinary class,
// created once and handed to everybody:
//   Angular:  @Injectable({ providedIn: 'root' })
//   NestJS:   providers: [PrinterQueue]
