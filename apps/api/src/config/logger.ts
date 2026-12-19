import pino from 'pino';
import { env } from './env';

export const logger = pino({
  level: env.logLevel,
  base: { service: 'enterprisex-api', env: env.appEnv },
  redact: ['req.headers.authorization', 'req.headers.cookie', 'password', 'passwordHash', 'token'],
  timestamp: pino.stdTimeFunctions.isoTime,
});
