export interface Video { readonly title: string; play(): string }

/** Loading it takes a long time and 2 GB of memory. */
export class RealVideo implements Video {
  constructor(readonly title: string, log: (line: string) => void) { log(`  loading "${title}" … 2 GB`); }
  play() { return `▶ ${this.title}`; }
}

// Looks like a video from outside. Decides if and when the real one is needed.
export class VideoProxy implements Video {
  private real: RealVideo | null = null;

  constructor(readonly title: string, private minAge: number, private viewerAge: number, private log: (line: string) => void) {}

  play(): string {
    if (this.viewerAge < this.minAge) return `Sorry, from ${this.minAge} years`;     // 1. may you?
    this.real ??= new RealVideo(this.title, this.log);                               // 2. load late, and once
    return this.real.play();
  }
}
