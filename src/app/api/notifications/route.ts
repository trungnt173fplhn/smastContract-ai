import { NextResponse } from 'next/server';
import { z } from 'zod';
import { getCurrentActor } from '@/core/security/auth';
import {
  listNotificationsForActor,
  markNotificationsRead,
} from '@/modules/notifications/notification.service';

export async function GET() {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const result = await listNotificationsForActor(actor, 30);
  return NextResponse.json(result);
}

const MarkReadSchema = z.object({
  id: z.string().optional(),
  markAll: z.boolean().optional(),
});

export async function PATCH(req: Request) {
  const actor = await getCurrentActor();
  if (!actor) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

  const body = MarkReadSchema.parse(await req.json());
  await markNotificationsRead(actor, body);
  return NextResponse.json({ ok: true });
}
