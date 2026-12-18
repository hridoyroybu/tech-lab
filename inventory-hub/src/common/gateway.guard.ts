import { CanActivate, ExecutionContext, Injectable, SetMetadata } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { AppConfig } from '../config/app-config';
import { DatabaseService } from '../database/database.service';
import { GatewayNonce } from '../database/entities/catalog.entities';
import { ForbiddenError } from './errors';
import { signaturesMatch, signGatewayRequest } from './gateway-signature';
import { RequestContext } from './request-context';

export const PUBLIC_ROUTE = 'public-route';
/** Marks a route that needs no gateway signature (health checks only). */
export const Public = () => SetMetadata(PUBLIC_ROUTE, true);

/**
 * Only the API gateway (backend) may call this service. The gateway checks the
 * user's login, then signs the request with a shared secret; we check that
 * signature. The service port itself is therefore useless to anyone else.
 */
@Injectable()
export class GatewayGuard implements CanActivate {
  private lastCleanup = 0;

  constructor(
    private readonly config: AppConfig,
    private readonly databases: DatabaseService,
    private readonly reflector: Reflector,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (this.reflector.getAllAndOverride<boolean>(PUBLIC_ROUTE, [context.getHandler(), context.getClass()])) return true;
    const req = context.switchToHttp().getRequest<Request>();
    const requestId = this.verifySignature(req);
    await this.useOnce(requestId);

    const email = (req.header('x-user-email') ?? '').toLowerCase();
    const ctx = RequestContext.current();
    if (ctx) ctx.user = { id: req.header('x-user-id')!, email, isAdmin: this.config.adminEmails.has(email) };
    return true;
  }

  private verifySignature(req: Request): string {
    const timestamp = req.header('x-gateway-timestamp');
    const requestId = req.header('x-request-id');
    const userId = req.header('x-user-id');
    const received = req.header('x-gateway-hmac');
    if (!timestamp || !requestId || !userId || !received) {
      throw new ForbiddenError('Requests must come through the API gateway.', 'GATEWAY_REQUIRED');
    }
    const age = Math.abs(Date.now() - Date.parse(timestamp));
    if (Number.isNaN(age) || age > this.config.gatewayToleranceSeconds * 1000) {
      throw new ForbiddenError('Request expired.', 'GATEWAY_EXPIRED');
    }
    const expected = signGatewayRequest(this.config.gatewaySecret, {
      timestamp, requestId, userId,
      method: req.method,
      pathWithQuery: req.originalUrl,
      email: req.header('x-user-email') ?? '',
      role: req.header('x-user-role') ?? '',
      contentLength: req.header('content-length') ?? '',
    });
    if (!signaturesMatch(received, expected)) throw new ForbiddenError('Invalid gateway signature.', 'GATEWAY_SIGNATURE_INVALID');
    return requestId;
  }

  /** Each signed request works once, so a captured one cannot be sent again. */
  private async useOnce(requestId: string): Promise<void> {
    const nonces = (await this.databases.catalog()).getRepository(GatewayNonce);
    const inserted = await nonces.createQueryBuilder().insert()
      .values({ requestId: requestId.slice(0, 100), expiresAt: new Date(Date.now() + this.config.gatewayToleranceSeconds * 2000) })
      .orIgnore().returning('request_id').execute();
    if (!inserted.raw.length) throw new ForbiddenError('This request was already used.', 'GATEWAY_REPLAY');

    if (Date.now() - this.lastCleanup > 60_000) {
      this.lastCleanup = Date.now();
      void nonces.createQueryBuilder().delete().where('expires_at < now()').execute().catch(() => undefined);
    }
  }
}
