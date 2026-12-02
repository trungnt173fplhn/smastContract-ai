import { redirect } from 'next/navigation';
import { getCurrentActor } from '@/core/security/auth';
import { listNotificationsForActor } from '@/modules/notifications/notification.service';

export async function requireShellContext() {
  const actor = await getCurrentActor();
  if (!actor) {
    redirect('/login');
  }

  const { notifications, unreadCount } = await listNotificationsForActor(actor, 25);

  const serializedNotifications = notifications.map((n) => ({
    ...n,
    createdAt: n.createdAt.toISOString(),
  }));

  return {
    actor,
    notifications: serializedNotifications,
    unreadCount,
  };
}
