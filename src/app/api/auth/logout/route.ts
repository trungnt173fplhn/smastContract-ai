import { NextResponse } from 'next/server';
import { getCurrentActor, SESSION_COOKIE_NAME } from '@/core/security/auth';
import { recordLogoutAudit } from '@/modules/auth/auth.service';

export async function POST() {
  const actor = await getCurrentActor();
  await recordLogoutAudit(actor);
  const res = NextResponse.json({ ok: true });
  res.cookies.delete(SESSION_COOKIE_NAME);
  return res;
}
