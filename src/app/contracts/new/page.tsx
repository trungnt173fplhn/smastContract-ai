import { redirect } from 'next/navigation';
import { prisma } from '@/core/db/prisma';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listTemplates } from '@/modules/templates/template.service';
import { parseClausesJson } from '@/modules/contracts/contract.domain';
import { NewContractView } from '@/modules/contracts/components/NewContractView';

export const dynamic = 'force-dynamic';

export default async function NewContractPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string }>;
}) {
  const params = await searchParams;
  const shell = await requireShellContext();

  if (shell.actor.role !== 'HR') {
    redirect('/contracts');
  }

  const [employees, templates] = await Promise.all([
    prisma.employeeProfile.findMany({
      include: { department: true },
      orderBy: [{ onboardingStatus: 'asc' }, { createdAt: 'desc' }],
    }),
    listTemplates(true),
  ]);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <NewContractView
        employees={employees.map((e) => ({
          id: e.id,
          employeeCode: e.employeeCode,
          fullName: e.fullName,
          position: e.position,
          departmentName: e.department.name,
          onboardingStatus: e.onboardingStatus,
        }))}
        templates={templates.map((t) => ({
          id: t.id,
          code: t.code,
          name: t.name,
          contractType: t.contractType,
          version: t.version,
          defaultWorkLocation: t.defaultWorkLocation,
          defaultWorkingHours: t.defaultWorkingHours,
          defaultBaseSalary: t.defaultBaseSalary,
          defaultAllowance: t.defaultAllowance,
          clauses: parseClausesJson(t.clausesJson),
        }))}
        preselectedEmployeeId={params.employeeId}
      />
    </AppShell>
  );
}
