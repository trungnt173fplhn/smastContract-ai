import { prisma } from '@/core/db/prisma';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listEmployeesForActor } from '@/modules/employees/employee.service';
import { EmployeesView } from '@/modules/employees/components/EmployeesView';

export const dynamic = 'force-dynamic';

export default async function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const params = await searchParams;
  const shell = await requireShellContext();

  const [employees, departments] = await Promise.all([
    listEmployeesForActor(shell.actor),
    prisma.department.findMany({ orderBy: { name: 'asc' } }),
  ]);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <EmployeesView
        actor={shell.actor}
        employees={employees.map((safe) => ({
          id: safe.id,
          employeeCode: safe.employeeCode,
          fullName: safe.fullName,
          email: safe.email,
          phone: safe.phone,
          departmentId: safe.departmentId,
          departmentName: safe.department.name,
          position: safe.position,
          employmentType: safe.employmentType,
          onboardingStatus: safe.onboardingStatus,
          nationalId: safe.nationalId,
          taxCode: safe.taxCode,
          bankName: safe.bankName,
          bankAccount: safe.bankAccount,
          address: safe.address,
          piiRestricted: safe.piiRestricted,
          latestContract: safe.contracts[0] ?? null,
        }))}
        departments={departments.map((d) => ({ id: d.id, name: d.name }))}
        defaultTab={params.tab === 'onboarding' ? 'onboarding' : 'directory'}
      />
    </AppShell>
  );
}
