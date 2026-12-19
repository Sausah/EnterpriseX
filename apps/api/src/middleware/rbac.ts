import type { Request, Response, NextFunction } from 'express';
import { AppError } from './errorHandler';

export function requirePermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (req.user.roles.includes('SUPER_ADMIN')) {
      next();
      return;
    }
    const granted = new Set(req.user.permissions);
    const hasAll = required.every((p) => granted.has(p));
    if (!hasAll) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Missing required permission: ${required.join(', ')}`
        )
      );
      return;
    }
    next();
  };
}

export function requireAnyPermission(...required: string[]) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user) {
      next(new AppError(401, 'UNAUTHORIZED', 'Authentication required'));
      return;
    }
    if (req.user.roles.includes('SUPER_ADMIN')) {
      next();
      return;
    }
    const granted = new Set(req.user.permissions);
    if (!required.some((p) => granted.has(p))) {
      next(
        new AppError(
          403,
          'FORBIDDEN',
          `Missing one of required permissions: ${required.join(', ')}`
        )
      );
      return;
    }
    next();
  };
}
