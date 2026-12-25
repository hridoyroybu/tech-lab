import { CanActivate, Injectable, UseGuards, applyDecorators } from '@nestjs/common';
import { In } from 'typeorm';
import { DatabaseService } from '../database/database.service';
import { ImportJob } from '../database/entities';
import { ConflictError, ForbiddenError } from './errors';
import { RequestContext } from './request-context';

/** Lets only the emails in INVENTORY_ADMIN_EMAILS through. Everyone else can view but not change. */
@Injectable()
export class AdminGuard implements CanActivate {
  canActivate(): boolean {
    if (!RequestContext.current()?.user?.isAdmin) {
      throw new ForbiddenError('Only inventory admins can do this. You can still view everything.', 'ADMIN_ONLY');
    }
    return true;
  }
}

/** A sample import replaces all data, so other changes wait until it is done. */
@Injectable()
export class NoImportRunningGuard implements CanActivate {
  constructor(private readonly databases: DatabaseService) {}

  async canActivate(): Promise<boolean> {
    if (await (await this.databases.catalog()).manager.existsBy(ImportJob, { status: In(['queued', 'running']) })) {
      throw new ConflictError('Sample data is being loaded. Try again when it is finished.', 'IMPORT_RUNNING');
    }
    return true;
  }
}

export const AdminOnly = () => applyDecorators(UseGuards(AdminGuard));
/** Put this on every controller method that changes inventory data. */
export const ChangesData = () => applyDecorators(UseGuards(AdminGuard, NoImportRunningGuard));
