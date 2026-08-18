import { Router, Request, Response } from 'express';
import { verifyToken } from '../auth/middleware';
import { dynamodbRouter } from './dynamodb.routes';
import { s3Router } from './s3.routes';
import { redisRouter } from './redis.routes';
import { lambdaRouter } from './lambda.routes';
import { nPlusOneRouter } from './n-plus-one.routes';
import { acidRouter } from './acid.routes';
import { httpDemoRouter } from './http-demo.routes';
import { pushRouter } from './push.routes';
import { rateLimitRouter } from './rate-limit.routes';
import { indexingRouter } from './indexing-real.routes';
import { serverSecurityRouter } from './server-security.routes';
import { sqlInjectionRouter } from './sql-injection.routes';
import { httpCacheRouter } from './http-cache.routes';
import { mqRouter } from './mq.routes';
import { lbRouter } from './lb.routes';
import { concurrencyRouter } from './concurrency.routes';
import { postgresLabRouter } from './postgres-lab.routes';

export const apiRouter = Router();

// Every /api/* route requires a valid Cognito access token. Routes that need
// to bypass auth (SSE, metrics, CORS demo) are mounted in index.ts *before*
// this router is attached.
apiRouter.use(verifyToken);

apiRouter.get('/me', (req: Request, res: Response) => {
  res.json({ user: req.user });
});

apiRouter.use('/dynamodb', dynamodbRouter);
apiRouter.use('/s3', s3Router);
apiRouter.use('/redis', redisRouter);
apiRouter.use('/lambda', lambdaRouter);
apiRouter.use('/n-plus-one', nPlusOneRouter);
apiRouter.use('/acid', acidRouter);
apiRouter.use('/http-demo', httpDemoRouter);
apiRouter.use('/push', pushRouter);
apiRouter.use('/rate-limit', rateLimitRouter);
apiRouter.use('/indexing', indexingRouter);
apiRouter.use('/server-security', serverSecurityRouter);
apiRouter.use('/sql-injection', sqlInjectionRouter);
apiRouter.use('/http-cache', httpCacheRouter);
apiRouter.use('/mq', mqRouter);
apiRouter.use('/lb', lbRouter);
apiRouter.use('/concurrency', concurrencyRouter);
apiRouter.use('/postgres-lab', postgresLabRouter);
