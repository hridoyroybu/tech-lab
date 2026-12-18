import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { AppConfig } from './config/app-config';
import { Migrator } from './database/migrator';
import { WorkerService } from './worker/worker.service';

export async function createApi(): Promise<NestExpressApplication> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger: ['error', 'warn', 'log'] });
  app.useBodyParser('json', { limit: '100kb' });
  app.disable('x-powered-by');
  app.enableShutdownHooks();
  return app;
}

async function main(): Promise<void> {
  const { role } = new AppConfig();
  if (role === 'api') {
    const app = await createApi();
    const { port, instance } = app.get(AppConfig);
    await app.listen(port, '0.0.0.0');
    new Logger('Main').log(`API ${instance} listens on ${port}`);
    return;
  }

  const context = await NestFactory.createApplicationContext(AppModule, { logger: ['error', 'warn', 'log'] });
  if (role === 'migrate') {
    await context.get(Migrator).run();
    await context.close();
    return;
  }
  const worker = context.get(WorkerService);
  process.once('SIGTERM', () => { worker.stop(); void context.close().then(() => process.exit(0)); });
  await worker.start();
}

if (require.main === module) {
  main().catch(err => { new Logger('Main').error(err); process.exit(1); });
}
