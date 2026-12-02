import { prisma } from '@/core/db/prisma';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listContractsForActor } from '@/modules/contracts/contract.service';
import { DashboardView } from '@/modules/dashboard/components/DashboardView';

export const dynamic = 'force-dynamic';

export default async function DashboardPage() {
  const shell = await requireShellContext();
  const { actor } = shell;

  const empWhere =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? {}
      : actor.role === 'DEPT_HEAD'
        ? { departmentId: actor.departmentId ?? '__NONE__' }
        : {
            OR: [
              { userId: actor.id },
              ...(actor.employeeProfileId ? [{ id: actor.employeeProfileId }] : []),
            ],
          };

  const [contracts, pendingEmployees, totalEmployees, highImpactPolicies] = await Promise.all([
    listContractsForActor(actor),
    prisma.employeeProfile.findMany({
      where: { ...empWhere, onboardingStatus: 'SUBMITTED_FOR_CONTRACT' },
      include: { department: true },
      orderBy: { createdAt: 'desc' },
    }),
    prisma.employeeProfile.count({ where: empWhere }),
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? prisma.policyUpdate.findMany({
          where: { impactLevel: 'HIGH', reviewStatus: 'NEW' },
          select: { id: true, title: true, impactLevel: true, sourceUrl: true },
          orderBy: { createdAt: 'desc' },
          take: 5,
        })
      : Promise.resolve([]),
  ]);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <DashboardView
        actor={actor}
        contracts={contracts.map((c) => ({
          id: c.id,
          contractCode: c.contractCode,
          version: c.version,
          title: c.title,
          status: c.status,
          position: c.position,
          departmentName: c.departmentName,
          baseSalary: c.baseSalary,
          endDate: c.endDate ? c.endDate.toISOString() : null,
          daysUntilExpiry: c.daysUntilExpiry,
          milestoneBucket: c.milestoneBucket,
          employee: c.employee,
          renewalReview: c.renewalReview
            ? {
                deptHeadDecision: c.renewalReview.deptHeadDecision,
                employeeResponse: c.renewalReview.employeeResponse,
                hrStatus: c.renewalReview.hrStatus,
              }
            : null,
        }))}
        pendingEmployees={pendingEmployees.map((e) => ({
          id: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          position: e.position,
          departmentName: e.department.name,
          profileSubmittedAt: e.profileSubmittedAt ? e.profileSubmittedAt.toISOString() : null,
        }))}
        totalEmployees={totalEmployees}
        highImpactPolicies={highImpactPolicies}
      />
    </AppShell>
  );
}
