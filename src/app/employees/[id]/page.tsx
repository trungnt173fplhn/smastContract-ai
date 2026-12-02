import { notFound, redirect } from 'next/navigation';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { getEmployeeDetailForActor } from '@/modules/employees/employee.service';
import { EmployeeDetailView } from '@/modules/employees/components/EmployeeDetailView';

export const dynamic = 'force-dynamic';

export default async function EmployeeDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const shell = await requireShellContext();

  let employee;
  try {
    employee = await getEmployeeDetailForActor(shell.actor, id);
  } catch {
    redirect('/employees');
  }

  if (!employee) notFound();

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <EmployeeDetailView
        actor={shell.actor}
        employee={{
          id: employee.id,
          employeeCode: employee.employeeCode,
          fullName: employee.fullName,
          email: employee.email,
          phone: employee.phone,
          departmentName: employee.department.name,
          position: employee.position,
          employmentType: employee.employmentType,
          onboardingStatus: employee.onboardingStatus,
          piiRestricted: employee.piiRestricted,
          nationalId: employee.nationalId,
          taxCode: employee.taxCode,
          bankName: employee.bankName,
          bankAccount: employee.bankAccount,
          address: employee.address,
          dateOfBirth: employee.dateOfBirth,
          emergencyContactName: employee.emergencyContactName,
          emergencyContactPhone: employee.emergencyContactPhone,
          contracts: employee.contracts.map((c) => ({
            id: c.id,
            contractCode: c.contractCode,
            version: c.version,
            title: c.title,
            contractType: c.contractType,
            status: c.status,
            position: c.position,
            baseSalary: c.baseSalary,
            allowance: c.allowance,
            startDate: c.startDate.toISOString(),
            endDate: c.endDate ? c.endDate.toISOString() : null,
            sha256Hash: c.sha256Hash,
            signatures: c.signatures.map((s) => ({
              id: s.id,
              signerName: s.signerName,
              signerRole: s.signerRole,
              verificationCode: s.verificationCode,
              signedAt: s.signedAt.toISOString(),
            })),
          })),
        }}
      />
    </AppShell>
  );
}
