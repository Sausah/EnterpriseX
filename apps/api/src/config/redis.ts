import Redis from 'ioredis';
import { env } from './env';
import { logger } from './logger';

let redisClient: Redis | null = null;

export function getRedis(): Redis | null {
  if (redisClient) return redisClient;
  try {
    redisClient = new Redis(env.redisUrl, {
      maxRetriesPerRequest: 1,
      enableOfflineQueue: false,
      lazyConnect: true,
      retryStrategy: (times) => (times > 3 ? null : Math.min(times * 250, 1000)),
    });
    redisClient.on('error', (err) => {
      logger.warn({ err: err.message }, 'Redis connection warning');
    });
    return redisClient;
  } catch (err) {
    logger.warn({ err }, 'Redis unavailable; continuing without cache');
    return null;
  }
}

export async function pingRedis(): Promise<boolean> {
  const client = getRedis();
  if (!client) return false;
  try {
    if (client.status === 'wait') {
      await client.connect();
    }
    const res = await client.ping();
    return res === 'PONG';
  } catch {
    return false;
  }
}
