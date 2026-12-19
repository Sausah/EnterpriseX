import type { Request, Response, NextFunction } from 'express';
import { prisma } from '../config/prisma';
import { Prisma } from '@prisma/client';

export function idempotency(scope: string) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    const key = req.header('idempotency-key')?.trim();
    if (!key || !req.user) {
      next();
      return;
    }

    try {
      const existing = await prisma.idempotencyKey.findUnique({
        where: {
          key_scope_userId: { key, scope, userId: req.user.sub },
        },
      });
      if (existing && existing.expiresAt > new Date()) {
        res.setHeader('X-Idempotent-Replay', 'true');
        res.status(existing.statusCode).json(existing.responseBody);
        return;
      }
    } catch {
      next();
      return;
    }

    const originalJson = res.json.bind(res);
    res.json = ((body: unknown) => {
      if (res.statusCode >= 200 && res.statusCode < 300 && req.user) {
        const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
        prisma.idempotencyKey
          .upsert({
            where: {
              key_scope_userId: { key, scope, userId: req.user.sub },
            },
            create: {
              key,
              scope,
              userId: req.user.sub,
              statusCode: res.statusCode,
              responseBody: body as Prisma.InputJsonValue,
              expiresAt,
            },
            update: {
              statusCode: res.statusCode,
              responseBody: body as Prisma.InputJsonValue,
              expiresAt,
            },
          })
          .catch(() => {
            // Non-blocking save failure
          });
      }
      return originalJson(body);
    }) as Response['json'];

    next();
  };
}
