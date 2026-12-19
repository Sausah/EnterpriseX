import type { Prisma } from '@prisma/client';

export interface AuditInput {
  organizationId: string;
  actorUserId?: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  requestId?: string | null;
  ipAddress?: string | null;
  beforeData?: unknown;
  afterData?: unknown;
}

export async function writeAuditLog(
  tx: Prisma.TransactionClient,
  input: AuditInput
): Promise<void> {
  await tx.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      resourceType: input.resourceType,
      resourceId: input.resourceId ?? null,
      requestId: input.requestId ?? null,
      ipAddress: input.ipAddress ?? null,
      beforeData: input.beforeData !== undefined ? (input.beforeData as Prisma.InputJsonValue) : undefined,
      afterData: input.afterData !== undefined ? (input.afterData as Prisma.InputJsonValue) : undefined,
    },
  });
}

export async function writeOutboxEvent(
  tx: Prisma.TransactionClient,
  input: {
    organizationId: string;
    eventType: string;
    aggregateType: string;
    aggregateId: string;
    payload: unknown;
  }
): Promise<void> {
  await tx.outboxEvent.create({
    data: {
      organizationId: input.organizationId,
      eventType: input.eventType,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      payload: input.payload as Prisma.InputJsonValue,
      status: 'PENDING',
    },
  });
}
