/** A small app with only the routes under test, and a signed-in user. */
import './fake-env';
import 'express-async-errors';
import express, { NextFunction, Request, RequestHandler, Response } from 'express';
import request from 'supertest';

export const USER = { sub: 'user-1', email: 'user@example.test' };

export function api(routes: Record<string, RequestHandler>) {
  const app = express();
  app.use(express.json());
  app.use((req, _res, next) => { req.user = { ...USER }; next(); });
  for (const [path, handler] of Object.entries(routes)) app.use(path, handler);
  app.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: 'Internal Server Error' });
  });
  return request(app);
}
