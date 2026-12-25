import { Request, Response, NextFunction } from 'express';
import { JWTPayload } from 'jose';
import { verifyAccessToken, verifyIdToken } from './cognito';

declare global {
  namespace Express {
    interface Request {
      user?: JWTPayload;
    }
  }
}

/**
 * Express middleware that extracts a Bearer access token from the
 * `Authorization` header, verifies it via Cognito, and attaches the decoded
 * JWT payload to `req.user` for downstream handlers. Responds 401 on any
 * missing/invalid/expired token without leaking the underlying reason.
 */
export async function verifyToken(req: Request, res: Response, next: NextFunction): Promise<void> {
  const authHeader = req.headers['authorization'];
  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized' });
    return;
  }

  const token = authHeader.slice(7);
  try {
    req.user = await verifyAccessToken(token);
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized' });
  }
}

/**
 * Adds the user's email to `req.user`. Access tokens don't contain it, so the
 * frontend also sends its ID token in `X-Id-Token`. It is only trusted when it
 * is valid, belongs to the same user, and the email was confirmed. Without it
 * the request continues with no email (the user just isn't an admin).
 * Must run after verifyToken.
 */
export async function attachVerifiedEmail(req: Request, _res: Response, next: NextFunction): Promise<void> {
  const token = req.headers['x-id-token'];
  if (typeof token === 'string' && token && req.user) {
    const id = await verifyIdToken(token).catch(() => null);
    if (id?.sub && id.sub === req.user.sub) req.user = { ...req.user, email: confirmedEmail(id) };
  }
  next();
}

/** Cognito users confirm their email; Google and similar logins ("identities") are confirmed by that provider. */
export function confirmedEmail(id: JWTPayload): string | undefined {
  const confirmed = id['email_verified'] === true || id['email_verified'] === 'true';
  const external = Array.isArray(id['identities']) && id['identities'].length > 0;
  return (confirmed || external) && typeof id['email'] === 'string' ? id['email'] : undefined;
}
