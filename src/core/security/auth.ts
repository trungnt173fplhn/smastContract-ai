import crypto from 'node:crypto';
import { cookies } from 'next/headers';
import { prisma } from '@/core/db/prisma';
import type { SessionActor } from './rbac';

export const SESSION_COOKIE_NAME = 'sc_ai_session';

function getSecret(): string {
  return process.env.SESSION_SECRET || 'smart-contract-ai-dev-fallback-secret';
}

export function signSessionUserId(userId: string): string {
  const sig = crypto.createHmac('sha256', getSecret()).update(userId).digest('hex');
  return `${userId}.${sig}`;
}

export function verifySignedSessionToken(token: string | undefined): string | null {
  if (!token) return null;
  const dotIdx = token.lastIndexOf('.');
  if (dotIdx <= 0) return null;
  const userId = token.slice(0, dotIdx);
  const sig = token.slice(dotIdx + 1);
  const expectedSig = crypto.createHmac('sha256', getSecret()).update(userId).digest('hex');
  const sigBuf = Buffer.from(sig, 'utf8');
  const expBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;
  return userId;
}

/**
 * Returns the currently authenticated user from the HMAC-signed session cookie, or null if unauthenticated.
 */
export async function getCurrentActor(): Promise<SessionActor | null> {
  const cookieStore = await cookies();
  const raw = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const verifiedUserId = verifySignedSessionToken(raw);
  if (!verifiedUserId) return null;

  const user = await prisma.user.findUnique({
    where: { id: verifiedUserId },
    include: { department: true, employeeProfile: { select: { id: true } } },
  });

  if (!user) return null;

  return {
    id: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    title: user.title,
    departmentId: user.departmentId,
    departmentName: user.department?.name ?? null,
    employeeProfileId: user.employeeProfile?.id ?? null,
  };
}
