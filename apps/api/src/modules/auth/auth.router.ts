import { Router } from 'express';
import { loginSchema, registerSchema } from '@enterprisex/shared';
import { validateBody } from '../../middleware/validate';
import { requireAuth } from '../../middleware/auth';
import { asyncHandler } from '../../lib/asyncHandler';
import { AppError } from '../../middleware/errorHandler';
import {
  clearAuthCookies,
  loadUserWithAccess,
  loginWithPassword,
  REFRESH_COOKIE,
  registerUser,
  revokeRefreshToken,
  rotateRefreshToken,
  sanitizeUser,
  setAuthCookies,
} from './auth.service';

export const authRouter = Router();

authRouter.post(
  '/login',
  validateBody(loginSchema),
  asyncHandler(async (req, res) => {
    const result = await loginWithPassword(req.body.email, req.body.password, req);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  })
);

authRouter.post(
  '/register',
  validateBody(registerSchema),
  asyncHandler(async (req, res) => {
    const result = await registerUser(req.body, req);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.status(201).json({
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  })
);

authRouter.post(
  '/refresh',
  asyncHandler(async (req, res) => {
    const raw =
      (req.cookies?.[REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined);
    if (!raw) {
      clearAuthCookies(res);
      throw new AppError(401, 'MISSING_REFRESH_TOKEN', 'Refresh token required');
    }
    const result = await rotateRefreshToken(raw, req);
    setAuthCookies(res, result.accessToken, result.refreshToken);
    res.json({
      user: result.user,
      accessToken: result.accessToken,
      refreshToken: result.refreshToken,
    });
  })
);

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    const raw =
      (req.cookies?.[REFRESH_COOKIE] as string | undefined) ||
      (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined);
    await revokeRefreshToken(raw);
    clearAuthCookies(res);
    res.json({ ok: true });
  })
);

authRouter.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    const user = await loadUserWithAccess(req.user!.sub);
    if (!user || !user.isActive) {
      throw new AppError(401, 'UNAUTHORIZED', 'Account unavailable');
    }
    res.json({ user: sanitizeUser(user) });
  })
);
