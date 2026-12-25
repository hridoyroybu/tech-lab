import { Injectable, NestMiddleware } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { RequestContext } from './request-context';

@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, _res: Response, next: NextFunction): void {
    const requestId = req.header('x-request-id') ?? randomUUID();
    const strong = req.header('x-read-after-write') === '1';
    RequestContext.run(new RequestContext(requestId, strong), next);
  }
}
