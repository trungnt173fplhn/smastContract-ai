import type { Role } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import type { SessionActor } from '@/core/security/rbac';

export async function listNotificationsForActor(actor: SessionActor, limit = 30) {
  const notifications = await prisma.notification.findMany({
    where: {
      recipientRole: actor.role,
      OR: [{ recipientUserId: null }, { recipientUserId: actor.id }],
    },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });

  return {
    notifications,
    unreadCount: notifications.filter((n) => !n.isRead).length,
  };
}

export async function markNotificationsRead(
  actor: SessionActor,
  opts: { id?: string; markAll?: boolean },
) {
  if (opts.markAll) {
    await prisma.notification.updateMany({
      where: {
        recipientRole: actor.role,
        OR: [{ recipientUserId: null }, { recipientUserId: actor.id }],
        isRead: false,
      },
      data: { isRead: true },
    });
  } else if (opts.id) {
    await prisma.notification.updateMany({
      where: {
        id: opts.id,
        recipientRole: actor.role,
        OR: [{ recipientUserId: null }, { recipientUserId: actor.id }],
      },
      data: { isRead: true },
    });
  }
}

export async function createDeduplicatedNotification(input: {
  recipientRole: Role;
  recipientUserId?: string | null;
  type: string;
  milestoneDays?: number | null;
  title: string;
  message: string;
  actionUrl: string;
  sourceUrl?: string | null;
  dedupeKey?: string;
}) {
  if (input.dedupeKey) {
    const existing = await prisma.notification.findUnique({
      where: { dedupeKey: input.dedupeKey },
    });
    if (existing) return null;
  }

  return prisma.notification.create({
    data: {
      recipientRole: input.recipientRole,
      recipientUserId: input.recipientUserId ?? null,
      type: input.type,
      milestoneDays: input.milestoneDays ?? null,
      title: input.title,
      message: input.message,
      actionUrl: input.actionUrl,
      sourceUrl: input.sourceUrl ?? null,
      dedupeKey: input.dedupeKey ?? null,
    },
  });
}
