import { Component, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { HttpClient } from '@angular/common/http';
import { forkJoin } from 'rxjs';
import { PageHeaderComponent } from '../../shared/components/page-header/page-header.component';
import { environment } from '../../environments/environment';

interface QueryEntry {
  sql: string;
  durationMs: number;
}

interface PostWithAuthor {
  id: number;
  title: string;
  author: { id: number; name: string; initials: string };
}

interface DemoResult {
  pattern: string;
  queryCount: number;
  totalMs: number;
  queryLog: QueryEntry[];
  posts: PostWithAuthor[];
}

type RunState = 'idle' | 'running' | 'done';

@Component({
  selector: 'app-n-plus-one',
  standalone: true,
  imports: [CommonModule, FormsModule, PageHeaderComponent],
  templateUrl: './n-plus-one.component.html',
  styleUrl: './n-plus-one.component.scss',
})
export class NPlusOneComponent implements OnDestroy {
  postCount = 8;
  runState: RunState = 'idle';

  naiveResult: DemoResult | null = null;
  optimizedResult: DemoResult | null = null;

  // Queries revealed so far in the animated log
  naiveVisible: QueryEntry[] = [];
  optimizedVisible: QueryEntry[] = [];

  private timers: ReturnType<typeof setInterval>[] = [];

  // ── Code snippets ────────────────────────────────────────────
  readonly naiveCode = `// ORM lazy-loading — runs N+1 queries
const posts = await Post.findAll({ limit: n });  // 1 query

for (const post of posts) {
  // Each access triggers a separate SELECT
  post.author = await Author.findByPk(post.authorId);
}
// Total: 1 + N queries → N = 10 posts = 11 queries`.trim();

  readonly optimizedCode = `// Eager-loading with JOIN or batch IN (...)
const posts = await Post.findAll({
  limit: n,
  include: [{ model: Author }],  // JOIN in one query
});
// Total: 1 query regardless of N

// Or manually with an IN clause:
const ids = posts.map(p => p.authorId);
const authors = await Author.findAll({
  where: { id: ids },            // 1 extra query, not N
});`.trim();

  readonly ormCode = `// Sequelize — the include option prevents N+1
Post.findAll({ include: Author });

// TypeORM — use relations in findOptions
postRepo.find({ relations: ['author'] });

// Prisma — include in the query
prisma.post.findMany({ include: { author: true } });

// DataLoader (GraphQL) — batches per-request
new DataLoader(ids => Author.findAll({ where: { id: ids } }));`.trim();

  constructor(private http: HttpClient) {}

  ngOnDestroy(): void {
    this.timers.forEach(t => clearInterval(t));
  }

  get speedup(): string {
    if (!this.naiveResult || !this.optimizedResult) return '';
    const ratio = this.naiveResult.totalMs / this.optimizedResult.totalMs;
    return ratio.toFixed(1) + '×';
  }

  get savedMs(): number {
    if (!this.naiveResult || !this.optimizedResult) return 0;
    return this.naiveResult.totalMs - this.optimizedResult.totalMs;
  }

  /**
   * Fires both endpoints concurrently with forkJoin so the totalMs comparison
   * is fair, then kicks off the staggered query-log animation that visualizes
   * the cascade of N+1 SELECTs against the single batched query.
   */
  runComparison(): void {
    this.timers.forEach(t => clearInterval(t));
    this.timers = [];
    this.naiveResult = null;
    this.optimizedResult = null;
    this.naiveVisible = [];
    this.optimizedVisible = [];
    this.runState = 'running';

    const base = `${environment.apiBaseUrl}/api/n-plus-one`;
    const params = `?count=${this.postCount}`;

    forkJoin({
      naive: this.http.get<DemoResult>(`${base}/naive${params}`),
      optimized: this.http.get<DemoResult>(`${base}/optimized${params}`),
    }).subscribe({
      next: ({ naive, optimized }) => {
        this.naiveResult = naive;
        this.optimizedResult = optimized;
        this.runState = 'done';
        this.animateQueries(naive, optimized);
      },
      error: () => {
        this.runState = 'idle';
      },
    });
  }

  /**
   * Reveals query-log entries on a timer so the naive pattern's cascade is
   * visually obvious. Optimized log uses a slightly slower interval since
   * there are only 1–2 entries — the naive timer fires every 80ms.
   */
  private animateQueries(naive: DemoResult, optimized: DemoResult): void {
    // Optimized: reveal both queries quickly
    let oIdx = 0;
    const oTimer = setInterval(() => {
      if (oIdx < optimized.queryLog.length) {
        this.optimizedVisible = optimized.queryLog.slice(0, oIdx + 1);
        oIdx++;
      } else {
        clearInterval(oTimer);
      }
    }, 120);
    this.timers.push(oTimer);

    // Naive: reveal one query every ~80ms so the cascade is visible
    let nIdx = 0;
    const nTimer = setInterval(() => {
      if (nIdx < naive.queryLog.length) {
        this.naiveVisible = naive.queryLog.slice(0, nIdx + 1);
        nIdx++;
      } else {
        clearInterval(nTimer);
      }
    }, 80);
    this.timers.push(nTimer);
  }
}
