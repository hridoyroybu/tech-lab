import { Request, Response, NextFunction } from 'express';

/**
 * User identity extracted from internal gateway headers.
 * Server 1 populates these after verifying the JWT — Server 2 trusts them
 * because gatewayGuard already verified the HMAC signature (which covers them).
 *
 * Tenancy: the gateway only vouches for *who* the user is. Organization
 * membership is owned by DataFlowHub itself (`external_user_mapping`), see
 * JobService.getOrCreateUser.
 */
export interface UserContext {
  userId: string;       // Cognito sub
  email: string;
  role: string;         // 'owner' | 'admin' | 'member'
  requestId: string;
}

/**
 * Extracts user context from the internal headers set by Server 1's proxy.
 * Must run AFTER gatewayGuard (which guarantees headers are present and authentic).
 *
 * Attaches the parsed context to `res.locals.user` so every downstream handler
 * can access it without re-parsing headers.
 */
export function requestContext(req: Request, res: Response, next: NextFunction): void {
  const ctx: UserContext = {
    userId:    req.headers['x-user-id'] as string,
    email:     (req.headers['x-user-email'] as string) ?? '',
    role:      (req.headers['x-user-role'] as string) ?? 'member',
    requestId: res.locals.requestId ?? (req.headers['x-request-id'] as string),
  };

  res.locals.user = ctx;
  next();
}

/**
 * Helper to retrieve the typed user context from any route handler.
 * Avoids repetitive `res.locals.user as UserContext` casts.
 */
export function getUserContext(res: Response): UserContext {
  return res.locals.user as UserContext;
}
