import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { listContractsForActor } from '@/modules/contracts/contract.service';
import { ContractsView } from '@/modules/contracts/components/ContractsView';

export const dynamic = 'force-dynamic';

export default async function ContractsPage() {
  const shell = await requireShellContext();
  const contracts = await listContractsForActor(shell.actor);

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <ContractsView
        actor={shell.actor}
        contracts={contracts.map((c) => ({
          id: c.id,
          contractCode: c.contractCode,
          version: c.version,
          title: c.title,
          contractType: c.contractType,
          status: c.status,
          position: c.position,
          departmentName: c.departmentName,
          baseSalary: c.baseSalary,
          allowance: c.allowance,
          startDate: c.startDate.toISOString(),
          endDate: c.endDate ? c.endDate.toISOString() : null,
          daysUntilExpiry: c.daysUntilExpiry,
          milestoneBucket: c.milestoneBucket,
          sha256Hash: c.sha256Hash,
          employee: c.employee,
          renewalReview: c.renewalReview
            ? {
                deptHeadDecision: c.renewalReview.deptHeadDecision,
                employeeResponse: c.renewalReview.employeeResponse,
                hrStatus: c.renewalReview.hrStatus,
              }
            : null,
        }))}
      />
    </AppShell>
  );
}
