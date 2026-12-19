import { describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { hashPassword, verifyPassword } from '../src/lib/password';
import {
  generateRefreshTokenRaw,
  hashToken,
  signAccessToken,
  verifyAccessToken,
} from '../src/lib/jwt';

describe('Auth, JWT & API security', () => {
  const app = createApp();

  it('returns healthy status from GET /api/v1/health with X-Request-ID', async () => {
    const res = await request(app).get('/api/v1/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.headers['x-request-id']).toBeDefined();
  });

  it('rejects unauthenticated access to protected ERP routes', async () => {
    const res = await request(app).get('/api/v1/dashboard/summary');
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHORIZED');
  });

  it('hashes and verifies passwords using bcryptjs cleanly', async () => {
    const hash = await hashPassword('Admin@123456');
    expect(hash).not.toBe('Admin@123456');
    expect(await verifyPassword('Admin@123456', hash)).toBe(true);
    expect(await verifyPassword('WrongPassword', hash)).toBe(false);
  });

  it('signs and verifies JWT access tokens and rejects tampered tokens', () => {
    const token = signAccessToken({
      sub: 'user-123',
      orgId: 'org-1',
      email: 'admin@enterprisex.com',
      name: 'Admin',
      roles: ['SUPER_ADMIN'],
      permissions: ['dashboard:view'],
    });
    const decoded = verifyAccessToken(token);
    expect(decoded.sub).toBe('user-123');
    expect(decoded.roles).toContain('SUPER_ADMIN');
    expect(() => verifyAccessToken(`${token}tampered`)).toThrow();
  });

  it('enforces RBAC permissions on protected endpoints', async () => {
    const employeeToken = signAccessToken({
      sub: 'emp-1',
      orgId: 'org-1',
      email: 'emp@enterprisex.com',
      name: 'Employee',
      roles: ['EMPLOYEE'],
      permissions: ['dashboard:view'],
    });
    const res = await request(app)
      .get('/api/v1/users')
      .set('Authorization', `Bearer ${employeeToken}`);
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe('FORBIDDEN');
  });

  it('hashes refresh tokens deterministically with SHA-256', () => {
    const raw = generateRefreshTokenRaw();
    expect(raw.length).toBeGreaterThan(32);
    expect(hashToken(raw)).toBe(hashToken(raw));
    expect(hashToken(raw)).not.toBe(raw);
  });
});
