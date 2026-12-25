import { Router, Request, Response } from 'express';
import webpush, { PushSubscription } from 'web-push';
import { logger } from '../lib/logger';

const router = Router();

// ── VAPID setup ───────────────────────────────────────────────
// Keys persist across restarts when set in .env.
// If absent, fresh keys are generated each session (subscriptions break on restart).
let vapidPublicKey: string;

const envPublic  = process.env['VAPID_PUBLIC_KEY'];
const envPrivate = process.env['VAPID_PRIVATE_KEY'];

if (envPublic && envPrivate) {
  vapidPublicKey = envPublic;
  webpush.setVapidDetails('mailto:demo@tech-lab.dev', envPublic, envPrivate);
} else {
  const keys = webpush.generateVAPIDKeys();
  vapidPublicKey = keys.publicKey;
  webpush.setVapidDetails('mailto:demo@tech-lab.dev', keys.publicKey, keys.privateKey);
  // Never log the private key: logs are copied around and kept far longer than a session.
  logger.warn('[Push] VAPID keys not in .env — generated temporary keys; subscriptions break on restart. ' +
    'Create permanent ones with "npx web-push generate-vapid-keys" and put them in backend/.env.');
}

// ── In-memory subscription store ─────────────────────────────
// Keyed by endpoint URL so re-subscribing overwrites the old entry.
const subscriptions = new Map<string, PushSubscription>();

// ── GET /vapid-public-key ─────────────────────────────────────
router.get('/vapid-public-key', (_req: Request, res: Response) => {
  res.json({ publicKey: vapidPublicKey });
});

// ── POST /subscribe ───────────────────────────────────────────
router.post('/subscribe', (req: Request, res: Response) => {
  const sub = req.body as PushSubscription;
  if (!sub?.endpoint) {
    res.status(400).json({ error: 'Invalid subscription object' });
    return;
  }
  subscriptions.set(sub.endpoint, sub);
  logger.info(`[Push] Subscribed: ${sub.endpoint.slice(0, 60)}… (total: ${subscriptions.size})`);
  res.status(201).json({ message: 'Subscribed', total: subscriptions.size });
});

// ── DELETE /unsubscribe ───────────────────────────────────────
router.delete('/unsubscribe', (req: Request, res: Response) => {
  const { endpoint } = req.body as { endpoint: string };
  if (endpoint) subscriptions.delete(endpoint);
  res.json({ message: 'Unsubscribed', total: subscriptions.size });
});

// ── POST /send ────────────────────────────────────────────────
/**
 * Fan out a notification to every stored subscription in parallel. Status
 * codes 404/410/401/403 from the push service mean the subscription is dead
 * (unsubscribed in-browser or signed with stale VAPID keys) — we evict those
 * so the list stays clean. Other failures are logged but kept for retry.
 */
router.post('/send', async (req: Request, res: Response) => {
  const { title, body, url } = req.body as { title: string; body: string; url?: string };

  if (!title || !body) {
    res.status(400).json({ error: 'title and body are required' });
    return;
  }

  if (subscriptions.size === 0) {
    res.status(400).json({ error: 'No active subscribers. Subscribe first.' });
    return;
  }

  const payload = JSON.stringify({ title, body, url: url ?? '/' });
  const results = { sent: 0, failed: 0, removed: 0 };

  const sends = [...subscriptions.values()].map(async (sub) => {
    try {
      await webpush.sendNotification(sub, payload);
      results.sent++;
    } catch (err: unknown) {
      const status = (err as { statusCode?: number }).statusCode;
      if (status === 410 || status === 404 || status === 401 || status === 403) {
        // Subscription expired, unregistered, or signed with a different VAPID key — remove it
        subscriptions.delete(sub.endpoint);
        results.removed++;
      } else {
        logger.error('[Push] sendNotification error:', status, (err as Error).message);
        results.failed++;
      }
    }
  });

  await Promise.all(sends);
  res.json({ ...results, total: subscriptions.size });
});

// ── GET /status ───────────────────────────────────────────────
router.get('/status', (_req: Request, res: Response) => {
  res.json({ subscribers: subscriptions.size });
});

export { router as pushRouter };
