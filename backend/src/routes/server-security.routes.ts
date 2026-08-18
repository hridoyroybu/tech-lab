import { Router } from 'express';

export const serverSecurityRouter = Router();

// Returns intentionally verbose error (BAD)
serverSecurityRouter.get('/bad-error', (_req, res) => {
  res.status(500).json({
    error: 'DatabaseError: Connection refused at 10.0.0.5:5432',
    stack: 'Error\n  at Query.run (/app/db/client.js:142:8)\n  at Layer.handle [as handle_request] (/app/node_modules/express/lib/router/layer.js:95:5)',
    query: "SELECT * FROM users WHERE id = '1' OR '1'='1'",
    config: { host: '10.0.0.5', port: 5432, user: 'admin' },
  });
});

// Returns generic safe error (GOOD)
serverSecurityRouter.get('/good-error', (_req, res) => {
  res.status(500).json({ error: 'An unexpected error occurred. Please try again later.' });
});
