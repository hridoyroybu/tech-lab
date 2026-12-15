import { Router, Request, Response } from 'express';
import {
  LabError,
  allocateOrder,
  clearPostgresLab,
  getPostgresLabSummary,
  resetPostgresLab,
} from '../lib/postgres-lab';
import * as admin from '../lib/postgres-lab-admin';
import { getPostgresLabDashboard } from '../lib/postgres-lab-dashboard';

const router = Router();

/** Maps validation and constraint errors to clear 4xx responses. */
function sendError(res: Response, err: unknown): void {
  if (err instanceof LabError) {
    res.status(err.status).json({ error: err.message });
    return;
  }
  const pg = err as { code?: string; detail?: string; constraint?: string };
  if (pg.code === '23505') {
    res.status(409).json({ error: `Already exists. ${pg.detail ?? ''}`.trim() });
    return;
  }
  if (pg.code === '23503') {
    res.status(409).json({ error: `Still used by other rows. ${pg.detail ?? ''}`.trim() });
    return;
  }
  if (pg.code === '23514') {
    res.status(400).json({ error: `Rule "${pg.constraint ?? 'check'}" was broken.` });
    return;
  }
  throw err;
}

/** Runs a write, then returns a message plus the fresh summary. */
function write(fn: (req: Request) => Promise<string>) {
  return async (req: Request, res: Response) => {
    try {
      const message = await fn(req);
      res.json({ message, summary: await getPostgresLabSummary() });
    } catch (err) {
      sendError(res, err);
    }
  };
}

/** Runs an order action that returns a transaction log. */
function orderAction(fn: (orderId: string) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      const result = await fn(req.params.orderId);
      res.json({ result, summary: await getPostgresLabSummary() });
    } catch (err) {
      sendError(res, err);
    }
  };
}

router.get('/summary', async (_req: Request, res: Response) => {
  res.json(await getPostgresLabSummary());
});

router.get('/dashboard', async (_req: Request, res: Response) => {
  res.json(await getPostgresLabDashboard());
});

router.post('/reset', write(async () => { await resetPostgresLab(); return 'Sample data loaded.'; }));
router.post('/clear', write(async () => { await clearPostgresLab(); return 'All data cleared.'; }));

router.post('/warehouses', write(req => admin.createWarehouse(req.body ?? {})));
router.put('/warehouses/:id', write(req => admin.updateWarehouse(req.params.id, req.body ?? {})));
router.delete('/warehouses/:id', write(req => admin.deleteWarehouse(req.params.id)));

router.post('/products', write(req => admin.createProduct(req.body ?? {})));
router.put('/products/:sku', write(req => admin.updateProduct(req.params.sku, req.body ?? {})));
router.delete('/products/:sku', write(req => admin.deleteProduct(req.params.sku)));

router.post('/customers', write(req => admin.createCustomer(req.body ?? {})));
router.put('/customers/:id', write(req => admin.updateCustomer(req.params.id, req.body ?? {})));
router.delete('/customers/:id', write(req => admin.deleteCustomer(req.params.id)));

router.post('/stock', write(req => admin.moveStock(req.body ?? {})));

router.post('/orders', write(req => admin.createOrder(req.body ?? {})));
router.put('/orders/:orderId', write(req => admin.updateOrder(req.params.orderId, req.body ?? {})));
router.delete('/orders/:orderId', write(req => admin.deleteOrder(req.params.orderId)));
router.post('/orders/:orderId/allocate', orderAction(allocateOrder));
router.post('/orders/:orderId/release', orderAction(admin.releaseOrder));
router.post('/orders/:orderId/ship', orderAction(admin.shipOrder));
router.post('/orders/:orderId/cancel', orderAction(admin.cancelOrder));

// Old path, kept so existing links keep working.
router.post('/allocate/:orderId', orderAction(allocateOrder));

export { router as postgresLabRouter };
