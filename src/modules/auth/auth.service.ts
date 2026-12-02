import { prisma } from '@/core/db/prisma';
import { verifyPassword } from '@/core/security/password';
import { signSessionUserId } from '@/core/security/auth';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';

export interface LoginResult {
  ok: boolean;
  error?: string;
  cookieValue?: string;
  user?: {
    id: string;
    email: string;
    fullName: string;
    role: string;
    title: string;
  };
}

export async function authenticateWithPassword(
  email: string,
  password: string,
): Promise<LoginResult> {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: { email: normalizedEmail },
  });

  if (!user || !verifyPassword(password, user.passwordHash)) {
    return {
      ok: false,
      error: 'Email hoặc mật khẩu không chính xác.',
    };
  }

  const cookieValue = signSessionUserId(user.id);

  await recordAuditLog({
    actorId: user.id,
    actorName: user.fullName,
    actorRole: user.role,
    action: 'USER_LOGIN',
    entityType: 'User',
    entityId: user.id,
    details: { email: user.email, role: user.role },
  });

  return {
    ok: true,
    cookieValue,
    user: {
      id: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role,
      title: user.title,
    },
  };
}

export async function recordLogoutAudit(actor: SessionActor | null) {
  if (!actor) return;
  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'USER_LOGOUT',
    entityType: 'User',
    entityId: actor.id,
    details: { email: actor.email },
  });
}

const PRIMARY_DEMO_EMAIL_BY_ROLE: Record<'HR' | 'DEPT_HEAD' | 'DIRECTOR' | 'EMPLOYEE', string> = {
  HR: 'hr@smartcontract.ai',
  DEPT_HEAD: 'tech.lead@smartcontract.ai',
  DIRECTOR: 'director@smartcontract.ai',
  EMPLOYEE: 'thuha@smartcontract.ai',
};

export async function listPrimaryDemoAccounts() {
  const users = await prisma.user.findMany({
    include: { department: true },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
  });
  const roles = ['HR', 'DEPT_HEAD', 'DIRECTOR', 'EMPLOYEE'] as const;
  return roles
    .map(
      (r) =>
        users.find((u) => u.role === r && u.email === PRIMARY_DEMO_EMAIL_BY_ROLE[r]) ??
        users.find((u) => u.role === r),
    )
    .filter((u): u is NonNullable<typeof u> => Boolean(u))
    .map((u) => ({
      id: u.id,
      email: u.email,
      fullName: u.fullName,
      role: u.role,
      title: u.title,
      departmentName: u.department?.name ?? null,
    }));
}
