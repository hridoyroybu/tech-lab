import { Router, Request, Response } from 'express';
import Database from 'better-sqlite3';

export const sqlInjectionRouter = Router();

// ── In-memory SQLite database ─────────────────────────────────
// better-sqlite3 is synchronous and ships with no deps — perfect for a
// throwaway in-process DB that we can safely let users DROP TABLE on.
const db = new Database(':memory:');

// ── Seed helpers ──────────────────────────────────────────────
/** Create the users table (if missing) and insert the 5-row demo dataset. Idempotent. */
function seedDatabase(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY,
      username TEXT,
      email TEXT,
      role TEXT
    )
  `);

  const count = (db.prepare('SELECT COUNT(*) as c FROM users').get() as { c: number }).c;
  if (count === 0) {
    const insert = db.prepare('INSERT INTO users (id, username, email, role) VALUES (?, ?, ?, ?)');
    insert.run(1, 'admin',   'admin@techlab.io',      'admin');
    insert.run(2, 'alice',   'alice@example.com',     'user');
    insert.run(3, 'bob',     'bob@example.com',       'user');
    insert.run(4, 'charlie', 'charlie@example.com',   'user');
    insert.run(5, 'eve',     'eve@example.com',       'user');
  }
}

// Seed on module load
seedDatabase();

// ── POST /vulnerable ─ string-concatenated query ──────────────
/**
 * Intentionally vulnerable: the user input is concatenated straight into the
 * SQL string. Demonstrates classic injection payloads — `' OR 1=1 --`,
 * UNION SELECT, even DROP TABLE. If a payload drops the users table, the
 * catch block recreates and re-seeds it so the demo keeps working.
 *
 * `injected` is a best-effort heuristic: more than 1 row returned, zero
 * rows from a non-empty input (likely WHERE-bypass syntax error), or known
 * injection markers in the input (catches single-row bypasses like
 * `admin'--` that legitimately return one row).
 */
sqlInjectionRouter.post('/vulnerable', (req: Request, res: Response) => {
  const { searchTerm = '' } = req.body as { searchTerm: string };

  const sql = `SELECT * FROM users WHERE username = '${searchTerm}'`;

  try {
    const results = db.prepare(sql).all() as { id: number; username: string; email: string; role: string }[];
    const rowCount = results.length;
    // Injected when: more rows than a normal single-user lookup would return,
    // OR zero rows despite non-empty input (e.g. input caused syntax that bypassed WHERE),
    // OR the SQL contains injection markers (handles single-row bypasses like admin'--)
    const injectionMarkers = ["'--", "' --", "'#", "OR ", "' OR", "1=1", "1 =1"];
    const looksInjected = injectionMarkers.some(m => searchTerm.toLowerCase().includes(m.toLowerCase()));
    const injected = rowCount > 1 || looksInjected || (searchTerm.trim() !== '' && rowCount === 0);

    res.json({ sql, results, rowCount, injected });
  } catch (err: unknown) {
    // Table may have been dropped — recreate and reseed
    try {
      db.exec('DROP TABLE IF EXISTS users');
      seedDatabase();
    } catch {
      // ignore secondary error
    }

    const message = err instanceof Error ? err.message : String(err);
    res.json({
      sql,
      results: [],
      rowCount: 0,
      injected: true,
      error: `Query failed: ${message}. Table has been recreated.`,
    });
  }
});

// ── POST /safe ─ parameterized query ──────────────────────────
/**
 * Same query, but the input is bound as a parameter (`?`). The SQL engine
 * treats it as a value, never as syntax, so `' OR 1=1 --` is searched for
 * literally and returns zero rows. This is the only correct fix — escaping
 * by hand is fragile.
 */
sqlInjectionRouter.post('/safe', (req: Request, res: Response) => {
  const { searchTerm = '' } = req.body as { searchTerm: string };

  const sql = `SELECT * FROM users WHERE username = ?`;

  try {
    const results = db.prepare(sql).all(searchTerm) as { id: number; username: string; email: string; role: string }[];
    const rowCount = results.length;

    res.json({ sql, results, rowCount, injected: false });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    res.status(500).json({ error: message });
  }
});
