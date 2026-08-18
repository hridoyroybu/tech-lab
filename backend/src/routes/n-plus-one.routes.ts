import { Router, Request, Response } from 'express';

const router = Router();

// ── In-memory dataset (simulates a relational DB) ────────────

interface Author {
  id: number;
  name: string;
  initials: string;
}

interface Post {
  id: number;
  title: string;
  authorId: number;
}

const AUTHORS: Record<number, Author> = {
  1: { id: 1, name: 'Alice Chen',     initials: 'AC' },
  2: { id: 2, name: 'Bob Martinez',   initials: 'BM' },
  3: { id: 3, name: 'Carol White',    initials: 'CW' },
  4: { id: 4, name: 'David Kim',      initials: 'DK' },
  5: { id: 5, name: 'Eva Patel',      initials: 'EP' },
};

const POSTS: Post[] = [
  { id: 1,  title: 'Understanding React Hooks',      authorId: 1 },
  { id: 2,  title: 'TypeScript Best Practices',      authorId: 2 },
  { id: 3,  title: 'CSS Grid Layout Guide',          authorId: 3 },
  { id: 4,  title: 'Node.js Performance Tips',       authorId: 1 },
  { id: 5,  title: 'GraphQL vs REST',                authorId: 4 },
  { id: 6,  title: 'Docker for Developers',          authorId: 5 },
  { id: 7,  title: 'AWS Lambda in Practice',         authorId: 2 },
  { id: 8,  title: 'MongoDB Schema Design',          authorId: 3 },
  { id: 9,  title: 'Redis Caching Strategies',       authorId: 4 },
  { id: 10, title: 'Angular State Management',       authorId: 5 },
  { id: 11, title: 'Vue 3 Composition API',          authorId: 1 },
  { id: 12, title: 'PostgreSQL Indexing',            authorId: 2 },
];

// Simulates one round-trip to the database (e.g. SELECT WHERE id = ?)
const QUERY_DELAY_MS = 40;
const sleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms));

// ── Naive — N+1 pattern ──────────────────────────────────────
// 1 query for posts + 1 query per post for its author = 1 + N queries
router.get('/naive', async (req: Request, res: Response) => {
  const count = Math.min(Math.max(parseInt(req.query['count'] as string) || 5, 1), 12);

  type QueryEntry = { sql: string; durationMs: number };
  const queryLog: QueryEntry[] = [];
  const t0 = Date.now();

  // Query 1: fetch posts
  await sleep(QUERY_DELAY_MS);
  const posts = POSTS.slice(0, count);
  queryLog.push({
    sql: `SELECT id, title, author_id FROM posts LIMIT ${count}`,
    durationMs: QUERY_DELAY_MS,
  });

  // N queries — one per post, run sequentially (classic ORM lazy-loading)
  const enriched = [];
  for (const post of posts) {
    await sleep(QUERY_DELAY_MS);
    const author = AUTHORS[post.authorId];
    queryLog.push({
      sql: `SELECT id, name FROM authors WHERE id = ${post.authorId}`,
      durationMs: QUERY_DELAY_MS,
    });
    enriched.push({ id: post.id, title: post.title, author });
  }

  res.json({
    pattern: 'naive',
    queryCount: queryLog.length,
    totalMs: Date.now() - t0,
    queryLog,
    posts: enriched,
  });
});

// ── Optimized — batch fetch ──────────────────────────────────
// 1 query for posts + 1 query for all authors at once = always 2 queries
router.get('/optimized', async (req: Request, res: Response) => {
  const count = Math.min(Math.max(parseInt(req.query['count'] as string) || 5, 1), 12);

  type QueryEntry = { sql: string; durationMs: number };
  const queryLog: QueryEntry[] = [];
  const t0 = Date.now();

  // Query 1: fetch posts
  await sleep(QUERY_DELAY_MS);
  const posts = POSTS.slice(0, count);
  queryLog.push({
    sql: `SELECT id, title, author_id FROM posts LIMIT ${count}`,
    durationMs: QUERY_DELAY_MS,
  });

  // Query 2: batch-fetch all needed authors with IN (...)
  const authorIds = [...new Set(posts.map(p => p.authorId))].sort((a, b) => a - b);
  await sleep(QUERY_DELAY_MS);
  const authorsMap: Record<number, Author> = {};
  for (const id of authorIds) authorsMap[id] = AUTHORS[id];
  queryLog.push({
    sql: `SELECT id, name FROM authors WHERE id IN (${authorIds.join(', ')})`,
    durationMs: QUERY_DELAY_MS,
  });

  const enriched = posts.map(p => ({
    id: p.id,
    title: p.title,
    author: authorsMap[p.authorId],
  }));

  res.json({
    pattern: 'optimized',
    queryCount: queryLog.length,
    totalMs: Date.now() - t0,
    queryLog,
    posts: enriched,
  });
});

export { router as nPlusOneRouter };
