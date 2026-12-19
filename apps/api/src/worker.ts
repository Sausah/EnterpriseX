import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { env } from './config/env';
import { logger } from './config/logger';
import { prisma } from './config/prisma';

const QUEUE_NAME = 'enterprisex-outbox';

async function startWorker() {
  const connection = new IORedis(env.redisUrl, { maxRetriesPerRequest: null });
  const queue = new Queue(QUEUE_NAME, { connection });

  const worker = new Worker(
    QUEUE_NAME,
    async (job) => {
      const event = await prisma.outboxEvent.findUnique({ where: { id: job.data.eventId } });
      if (!event || event.status === 'PUBLISHED') return;

      logger.info(
        { eventId: event.id, eventType: event.eventType, aggregateId: event.aggregateId },
        'Processing outbox event'
      );

      await prisma.outboxEvent.update({
        where: { id: event.id },
        data: { status: 'PUBLISHED', processedAt: new Date() },
      });
    },
    { connection }
  );

  worker.on('failed', async (job, err) => {
    logger.error({ jobId: job?.id, err: err.message }, 'Outbox job failed');
    if (job?.data?.eventId) {
      await prisma.outboxEvent
        .update({
          where: { id: job.data.eventId },
          data: { status: 'FAILED', lastError: err.message, attempts: { increment: 1 } },
        })
        .catch(() => undefined);
    }
  });

  // Poll pending transactional outbox rows and enqueue idempotently
  const poll = async () => {
    try {
      const pending = await prisma.outboxEvent.findMany({
        where: { status: 'PENDING' },
        orderBy: { createdAt: 'asc' },
        take: 25,
      });
      for (const evt of pending) {
        await prisma.outboxEvent.update({
          where: { id: evt.id },
          data: { status: 'PROCESSING', attempts: { increment: 1 } },
        });
        await queue.add(
          evt.eventType,
          { eventId: evt.id },
          {
            jobId: evt.id,
            attempts: 3,
            backoff: { type: 'exponential', delay: 2000 },
            removeOnComplete: 100,
          }
        );
      }
    } catch (err) {
      logger.warn({ err }, 'Outbox poll cycle warning');
    }
  };

  setInterval(() => void poll(), 5000);
  logger.info('EnterpriseX BullMQ outbox worker started');
}

startWorker().catch((err) => {
  logger.error({ err }, 'Worker startup error');
  process.exit(1);
});
