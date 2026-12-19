import { Router } from 'express';
import { prisma } from '../../config/prisma';
import { pingRedis } from '../../config/redis';
import { env } from '../../config/env';

export const healthRouter = Router();

healthRouter.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'enterprisex-api',
    env: env.appEnv,
    timestamp: new Date().toISOString(),
  });
});

healthRouter.get('/ready', async (_req, res) => {
  let dbOk = false;
  try {
    await prisma.$queryRaw`SELECT 1`;
    dbOk = true;
  } catch {
    dbOk = false;
  }
  const redisOk = await pingRedis();
  const status = dbOk ? 200 : 503;
  res.status(status).json({
    status: dbOk ? 'ready' : 'degraded',
    checks: {
      database: dbOk ? 'up' : 'down',
      redis: redisOk ? 'up' : 'degraded',
    },
    timestamp: new Date().toISOString(),
  });
});
