import { Request, Response, NextFunction } from 'express';
import { JWTPayload } from 'jose';
import { verifyAccessToken } from './cognito';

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
