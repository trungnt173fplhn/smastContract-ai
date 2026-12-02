import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import {
  listSalaryFormCandidatesForActor,
  listSalaryRequestsForActor,
  type SalaryAiAdvisoryResult,
} from '@/modules/salary-requests/salary-request.service';
import { SalaryRequestsView } from '@/modules/salary-requests/components/SalaryRequestsView';

export const dynamic = 'force-dynamic';

export default async function SalaryRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ highlight?: string }>;
}) {
  const params = await searchParams;
  const shell = await requireShellContext();

  const [requests, candidates] = await Promise.all([
    listSalaryRequestsForActor(shell.actor),
    listSalaryFormCandidatesForActor(shell.actor),
  ]);

  const rows = requests.map((r) => {
    let advisory: SalaryAiAdvisoryResult | null = null;
    if (r.aiAdvisoryJson) {
      try {
        advisory = JSON.parse(r.aiAdvisoryJson) as SalaryAiAdvisoryResult;
      } catch {
        advisory = null;
      }
    }
    return {
      id: r.id,
      requestCode: r.requestCode,
      status: r.status,
      departmentId: r.departmentId,
      departmentName: r.department.name,
      employee: {
        id: r.employee.id,
        employeeCode: r.employee.employeeCode,
        fullName: r.employee.fullName,
        position: r.employee.position,
      },
      createdByName: r.createdBy.fullName,
      createdByRole: r.createdBy.role,
      sourceContractCode: r.sourceContract
        ? `${r.sourceContract.contractCode} (v${r.sourceContract.version})`
        : null,
      resultingContract: r.resultingContract,
      currentBaseSalary: r.currentBaseSalary,
      currentAllowance: r.currentAllowance,
      proposedBaseSalary: r.proposedBaseSalary,
      proposedAllowance: r.proposedAllowance,
      currentPosition: r.currentPosition,
      proposedPosition: r.proposedPosition,
      effectiveDate: r.effectiveDate.toISOString(),
      reason: r.reason,
      sha256Hash: r.sha256Hash,
      rejectionReason: r.rejectionReason,
      advisory,
      signatures: r.signatures.map((s) => ({
        id: s.id,
        signerRole: s.signerRole,
        signerName: s.signerName,
        signatureImage: s.signatureImage,
        verificationCode: s.verificationCode,
        comment: s.comment,
        signedAt: s.signedAt.toISOString(),
      })),
      createdAt: r.createdAt.toISOString(),
    };
  });

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <SalaryRequestsView
        actor={shell.actor}
        requests={rows}
        candidates={candidates}
        highlightId={params.highlight}
      />
    </AppShell>
  );
}
