import { Router, Request, Response } from 'express';
import {
  allocateOrder,
  ensurePostgresLab,
  getPostgresLabSummary,
  resetPostgresLab,
} from '../lib/postgres-lab';

const router = Router();

router.get('/summary', async (_req: Request, res: Response) => {
  const summary = await getPostgresLabSummary();
  res.json(summary);
});

router.post('/reset', async (_req: Request, res: Response) => {
  await ensurePostgresLab();
  await resetPostgresLab();
  const summary = await getPostgresLabSummary();
  res.json(summary);
});

router.post('/allocate/:orderId', async (req: Request, res: Response) => {
  const result = await allocateOrder(req.params.orderId);
  const summary = await getPostgresLabSummary();
  res.json({ result, summary });
});

export { router as postgresLabRouter };
