import { Router, Request, Response, NextFunction } from 'express';
import {
  allocateOrder,
  clearPostgresLab,
  getPostgresLabSummary,
  resetPostgresLab,
} from '../lib/postgres-lab';
import * as admin from '../lib/postgres-lab-admin';
import { getPostgresLabDashboard } from '../lib/postgres-lab-dashboard';
import { toHttpError } from '../lib/postgres-lab-errors';

const router = Router();

/**
 * Sends LabErrors and known constraint errors as 4xx. Anything else is a
 * real bug: hand it to Express's error handler (500). Express 4 does not
 * catch rejected promises itself, so re-throwing here would leave the
 * request hanging and could crash the process.
 */
function sendError(res: Response, next: NextFunction, err: unknown): void {
  const mapped = toHttpError(err);
  if (!mapped) {
    next(err);
    return;
  }
  res.status(mapped.status).json(mapped.body);
}

/** Wraps an async handler so every failure ends in a response. */
function handle(fn: (req: Request, res: Response) => Promise<void>) {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await fn(req, res);
    } catch (err) {
      sendError(res, next, err);
    }
  };
}

/** Runs a write, then returns a message plus the fresh summary. */
function write(fn: (req: Request) => Promise<string>) {
  return handle(async (req, res) => {
    const message = await fn(req);
    res.json({ message, summary: await getPostgresLabSummary() });
  });
}

/** Runs an order action that returns a transaction log. */
function orderAction(fn: (orderId: string) => Promise<unknown>) {
  return handle(async (req, res) => {
    const result = await fn(req.params.orderId);
    res.json({ result, summary: await getPostgresLabSummary() });
  });
}

router.get('/summary', handle(async (_req, res) => {
  res.json(await getPostgresLabSummary());
}));

router.get('/dashboard', handle(async (_req, res) => {
  res.json(await getPostgresLabDashboard());
}));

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
