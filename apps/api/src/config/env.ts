import dotenv from 'dotenv';
import path from 'node:path';

dotenv.config({ path: path.resolve(process.cwd(), '.env') });
dotenv.config({ path: path.resolve(process.cwd(), '../../.env') });

const isProd = process.env.NODE_ENV === 'production';

function requireSecret(name: string, devFallback: string): string {
  const val = process.env[name];
  if (val && val.length >= 16) return val;
  if (isProd && process.env.APP_ENV === 'production') {
    throw new Error(`Missing required secret environment variable: ${name}`);
  }
  return devFallback;
}

export const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  appEnv: process.env.APP_ENV || 'development',
  port: Number(process.env.API_PORT || process.env.PORT || 4000),
  logLevel: process.env.LOG_LEVEL || 'info',
  databaseUrl:
    process.env.DATABASE_URL ||
    'postgresql://enterprisex:change-me-local-dev-password@localhost:5432/enterprisex_erp?schema=public',
  redisUrl: process.env.REDIS_URL || 'redis://localhost:6379',
  corsOrigins: (
    process.env.CORS_ORIGIN ||
    'http://localhost:3000,http://127.0.0.1:3000,http://localhost:8080,http://127.0.0.1:8080'
  )
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean),
  jwtAccessSecret: requireSecret(
    'JWT_ACCESS_SECRET',
    'enterprisex-dev-access-secret-key-min-32-chars'
  ),
  jwtRefreshSecret: requireSecret(
    'JWT_REFRESH_SECRET',
    'enterprisex-dev-refresh-secret-key-min-32-chars'
  ),
  jwtAccessTtl: process.env.JWT_ACCESS_TTL || '15m',
  jwtRefreshTtlDays: Number(process.env.JWT_REFRESH_TTL_DAYS || 7),
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  cookieSameSite: (process.env.COOKIE_SAME_SITE || 'lax') as 'lax' | 'strict' | 'none',
  allowSelfRegistration: process.env.ALLOW_SELF_REGISTRATION !== 'false',
  rateLimitWindowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 60_000),
  rateLimitMax: Number(process.env.RATE_LIMIT_MAX || 300),
  authRateLimitMax: Number(process.env.AUTH_RATE_LIMIT_MAX || 60),
  aiServiceUrl: process.env.AI_SERVICE_URL || 'http://localhost:8000',
  aiInternalToken: requireSecret(
    'AI_INTERNAL_TOKEN',
    'enterprisex-dev-internal-service-token-32'
  ),
};
