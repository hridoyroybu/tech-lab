// Builds an Express app that serves the PostgreSQL lab routes exactly like
// the real backend (same router, JSON parser and 500 handler), for HTTP tests.
import express, { NextFunction, Request, Response } from 'express';
import { verifyToken } from '../../../src/auth/middleware';
import { postgresLabRouter } from '../../../src/routes/postgres-lab.routes';

/**
 * auth 'real'  → the real Cognito token check (verifyToken), as in /api.
 * auth 'user'  → a signed-in user is assumed. This is test wiring only:
 *                the router is mounted directly, nothing in src/ changes.
 */
export function buildLabApp(auth: 'real' | 'user'): express.Express {
  const app = express();
  app.use(express.json());
  const guard = auth === 'real'
    ? verifyToken
    : (req: Request, _res: Response, next: NextFunction) => {
        req.user = { sub: 'test-user' };
        next();
      };
  app.use('/api/postgres-lab', guard, postgresLabRouter);
  // Same final handler as src/index.ts
  app.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Internal Server Error' });
  });
  return app;
}
