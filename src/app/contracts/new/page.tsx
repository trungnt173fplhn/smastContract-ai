import { redirect } from 'next/navigation';
import { prisma } from '@/core/db/prisma';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listTemplates } from '@/modules/templates/template.service';
import { parseClausesJson } from '@/modules/contracts/contract.domain';
import {
  NewContractView,
  type ApprovedSalaryPrefill,
} from '@/modules/contracts/components/NewContractView';

export const dynamic = 'force-dynamic';

export default async function NewContractPage({
  searchParams,
}: {
  searchParams: Promise<{ employeeId?: string; salaryRequestId?: string }>;
}) {
  const params = await searchParams;
  const shell = await requireShellContext();

  if (shell.actor.role !== 'HR') {
    redirect('/contracts');
  }

  const [employees, templates, salaryReq] = await Promise.all([
    prisma.employeeProfile.findMany({
      include: { department: true },
      orderBy: [{ onboardingStatus: 'asc' }, { createdAt: 'desc' }],
    }),
    listTemplates(true),
    params.salaryRequestId
      ? prisma.salaryAdjustmentRequest.findUnique({
          where: { id: params.salaryRequestId },
          include: {
            employee: { select: { id: true, fullName: true, employeeCode: true } },
            resultingContract: { select: { id: true } },
            signatures: { select: { signerRole: true, signerName: true, verificationCode: true } },
          },
        })
      : Promise.resolve(null),
  ]);

  let approvedSalaryRequest: ApprovedSalaryPrefill | null = null;
  if (
    salaryReq &&
    salaryReq.status === 'APPROVED' &&
    !salaryReq.resultingContract &&
    salaryReq.signatures.some((s) => s.signerRole === 'DEPT_HEAD') &&
    salaryReq.signatures.some((s) => s.signerRole === 'DIRECTOR')
  ) {
    const deptSig = salaryReq.signatures.find((s) => s.signerRole === 'DEPT_HEAD');
    const dirSig = salaryReq.signatures.find((s) => s.signerRole === 'DIRECTOR');
    approvedSalaryRequest = {
      id: salaryReq.id,
      requestCode: salaryReq.requestCode,
      employeeId: salaryReq.employeeId,
      employeeName: `${salaryReq.employee.fullName} (${salaryReq.employee.employeeCode})`,
      proposedPosition: salaryReq.proposedPosition,
      proposedBaseSalary: salaryReq.proposedBaseSalary,
      proposedAllowance: salaryReq.proposedAllowance,
      effectiveDate: salaryReq.effectiveDate.toISOString().slice(0, 10),
      reason: salaryReq.reason,
      deptHeadSignerName: deptSig ? `${deptSig.signerName} (${deptSig.verificationCode})` : '',
      directorSignerName: dirSig ? `${dirSig.signerName} (${dirSig.verificationCode})` : '',
    };
  }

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
        approvedSalaryRequest={approvedSalaryRequest}
      />
    </AppShell>
  );
}
