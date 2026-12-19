import { randomUUID } from 'node:crypto';
import type { Response, Request } from 'express';
import { prisma } from '../../config/prisma';
import { env } from '../../config/env';
import { AppError } from '../../middleware/errorHandler';
import {
  generateRefreshTokenRaw,
  hashToken,
  refreshTokenExpiry,
  signAccessToken,
} from '../../lib/jwt';
import { hashPassword, verifyPassword } from '../../lib/password';
import { writeAuditLog } from '../../lib/audit';

export const REFRESH_COOKIE = 'ex_refresh_token';
export const ACCESS_COOKIE = 'ex_access_token';
const REFRESH_GRACE_MS = 5000;

export function setAuthCookies(res: Response, accessToken: string, refreshToken: string): void {
  const common = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  } as const;

  res.cookie(ACCESS_COOKIE, accessToken, {
    ...common,
    maxAge: 15 * 60 * 1000,
  });
  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...common,
    maxAge: env.jwtRefreshTtlDays * 24 * 60 * 60 * 1000,
  });
}

export function clearAuthCookies(res: Response): void {
  const common = {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSameSite,
    path: '/',
  } as const;
  res.clearCookie(ACCESS_COOKIE, common);
  res.clearCookie(REFRESH_COOKIE, common);
}

export async function loadUserWithAccess(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    include: {
      organization: { select: { id: true, code: true, name: true, baseCurrency: true } },
      branch: { select: { id: true, code: true, name: true } },
      department: { select: { id: true, code: true, name: true } },
      userRoles: {
        include: {
          role: {
            include: {
              rolePermissions: {
                include: { permission: true },
              },
            },
          },
        },
      },
    },
  });
  if (!user) return null;

  const roles = user.userRoles.map((ur) => ur.role.code);
  const permSet = new Set<string>();
  for (const ur of user.userRoles) {
    for (const rp of ur.role.rolePermissions) {
      permSet.add(rp.permission.code);
    }
  }
  const permissions = Array.from(permSet).sort();

  return {
    id: user.id,
    organizationId: user.organizationId,
    organization: user.organization,
    branch: user.branch,
    department: user.department,
    email: user.email,
    name: user.name,
    isActive: user.isActive,
    passwordHash: user.passwordHash,
    lastLoginAt: user.lastLoginAt,
    roles,
    permissions,
  };
}

function sanitizeUser(u: NonNullable<Awaited<ReturnType<typeof loadUserWithAccess>>>) {
  return {
    id: u.id,
    organizationId: u.organizationId,
    organization: u.organization,
    branch: u.branch,
    department: u.department,
    email: u.email,
    name: u.name,
    roles: u.roles,
    permissions: u.permissions,
    lastLoginAt: u.lastLoginAt,
  };
}

export async function issueSession(
  user: NonNullable<Awaited<ReturnType<typeof loadUserWithAccess>>>,
  req: Request,
  familyId?: string
) {
  const accessToken = signAccessToken({
    sub: user.id,
    orgId: user.organizationId,
    email: user.email,
    name: user.name,
    roles: user.roles,
    permissions: user.permissions,
  });
  const refreshRaw = generateRefreshTokenRaw();
  const tokenHash = hashToken(refreshRaw);
  const expiresAt = refreshTokenExpiry();

  await prisma.refreshToken.create({
    data: {
      userId: user.id,
      tokenHash,
      familyId: familyId ?? randomUUID(),
      expiresAt,
      userAgent: req.header('user-agent')?.slice(0, 250),
      ipAddress: req.ip,
    },
  });

  return { accessToken, refreshToken: refreshRaw, tokenHash, expiresAt };
}

export async function loginWithPassword(email: string, password: string, req: Request) {
  const normalizedEmail = email.trim().toLowerCase();
  const found = await prisma.user.findUnique({ where: { email: normalizedEmail } });
  if (!found || !found.isActive) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }
  const ok = await verifyPassword(password, found.passwordHash);
  if (!ok) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
  }

  const user = await loadUserWithAccess(found.id);
  if (!user || !user.isActive) {
    throw new AppError(401, 'ACCOUNT_DISABLED', 'User account is disabled');
  }

  const session = await issueSession(user, req);

  await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
    await writeAuditLog(tx, {
      organizationId: user.organizationId,
      actorUserId: user.id,
      action: 'AUTH_LOGIN',
      resourceType: 'User',
      resourceId: user.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });
  });

  return {
    user: sanitizeUser(user),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  };
}

export async function registerUser(
  input: { name: string; email: string; password: string },
  req: Request
) {
  if (!env.allowSelfRegistration) {
    throw new AppError(403, 'REGISTRATION_DISABLED', 'Self-registration is disabled');
  }
  const email = input.email.trim().toLowerCase();
  const exists = await prisma.user.findUnique({ where: { email } });
  if (exists) {
    throw new AppError(409, 'EMAIL_EXISTS', 'An account with this email already exists');
  }

  const org = await prisma.organization.findFirst({ where: { isActive: true } });
  if (!org) {
    throw new AppError(500, 'NO_ORGANIZATION', 'No active organization configured');
  }

  const employeeRole = await prisma.role.findUnique({
    where: { organizationId_code: { organizationId: org.id, code: 'EMPLOYEE' } },
  });
  const passwordHash = await hashPassword(input.password);

  const created = await prisma.$transaction(async (tx) => {
    const u = await tx.user.create({
      data: {
        organizationId: org.id,
        email,
        name: input.name.trim(),
        passwordHash,
        isActive: true,
        userRoles: employeeRole ? { create: [{ roleId: employeeRole.id }] } : undefined,
      },
    });
    await writeAuditLog(tx, {
      organizationId: org.id,
      actorUserId: u.id,
      action: 'AUTH_REGISTER',
      resourceType: 'User',
      resourceId: u.id,
      requestId: req.requestId,
      ipAddress: req.ip,
    });
    return u;
  });

  const user = await loadUserWithAccess(created.id);
  if (!user) throw new AppError(500, 'USER_LOAD_FAILED', 'Failed to load created user');
  const session = await issueSession(user, req);

  return {
    user: sanitizeUser(user),
    accessToken: session.accessToken,
    refreshToken: session.refreshToken,
  };
}

export async function rotateRefreshToken(rawToken: string, req: Request) {
  const tokenHash = hashToken(rawToken);
  const existing = await prisma.refreshToken.findUnique({ where: { tokenHash } });
  if (!existing) {
    throw new AppError(401, 'INVALID_REFRESH_TOKEN', 'Refresh token is invalid');
  }
  if (existing.expiresAt <= new Date()) {
    throw new AppError(401, 'REFRESH_TOKEN_EXPIRED', 'Refresh token has expired');
  }

  if (existing.revokedAt) {
    const elapsed = Date.now() - existing.revokedAt.getTime();
    if (elapsed > REFRESH_GRACE_MS) {
      // Token reuse detected: revoke entire family
      await prisma.refreshToken.updateMany({
        where: { familyId: existing.familyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      throw new AppError(401, 'REFRESH_TOKEN_REUSED', 'Session revoked due to token reuse');
    }
    throw new AppError(401, 'REFRESH_IN_PROGRESS', 'Token recently rotated, retry with latest token');
  }

  const user = await loadUserWithAccess(existing.userId);
  if (!user || !user.isActive) {
    throw new AppError(401, 'ACCOUNT_DISABLED', 'User account is unavailable');
  }

  const next = await issueSession(user, req, existing.familyId);
  await prisma.refreshToken.update({
    where: { id: existing.id },
    data: { revokedAt: new Date(), replacedBy: next.tokenHash },
  });

  return {
    user: sanitizeUser(user),
    accessToken: next.accessToken,
    refreshToken: next.refreshToken,
  };
}

export async function revokeRefreshToken(rawToken?: string) {
  if (!rawToken) return;
  const tokenHash = hashToken(rawToken);
  await prisma.refreshToken.updateMany({
    where: { tokenHash, revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

export { sanitizeUser };
