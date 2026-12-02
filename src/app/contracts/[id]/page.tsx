import { notFound, redirect } from 'next/navigation';
import { requireShellContext } from '@/shared/shell-data';
import { AppShell } from '@/shared/components/AppShell';
import { getContractDetailForActor } from '@/modules/contracts/contract.service';
import { parseClausesJson } from '@/modules/contracts/contract.domain';
import type { AiContractReviewResult } from '@/modules/contracts/contract-ai.service';
import { ContractDetailView } from '@/modules/contracts/components/ContractDetailView';

export const dynamic = 'force-dynamic';

export default async function ContractDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const shell = await requireShellContext();

  let contract;
  try {
    contract = await getContractDetailForActor(shell.actor, id);
  } catch {
    redirect('/contracts');
  }

  if (!contract) notFound();

  let aiReview: AiContractReviewResult | null = null;
  if (contract.aiReviewJson) {
    try {
      aiReview = JSON.parse(contract.aiReviewJson) as AiContractReviewResult;
    } catch {
      aiReview = null;
    }
  }

  return (
    <AppShell
      actor={shell.actor}
      notifications={shell.notifications}
      unreadCount={shell.unreadCount}
    >
      <ContractDetailView
        actor={shell.actor}
        contract={{
          id: contract.id,
          contractCode: contract.contractCode,
          version: contract.version,
          parentContractId: contract.parentContractId,
          template: contract.template,
          title: contract.title,
          contractType: contract.contractType,
          status: contract.status,
          position: contract.position,
          departmentName: contract.departmentName,
          workLocation: contract.workLocation,
          baseSalary: contract.baseSalary,
          allowance: contract.allowance,
          workingHours: contract.workingHours,
          startDate: contract.startDate.toISOString(),
          endDate: contract.endDate ? contract.endDate.toISOString() : null,
          clauses: parseClausesJson(contract.clausesJson),
          notes: contract.notes,
          sha256Hash: contract.sha256Hash,
          lockedAt: contract.lockedAt ? contract.lockedAt.toISOString() : null,
          aiReview,
          daysUntilExpiry: contract.daysUntilExpiry,
          milestoneBucket: contract.milestoneBucket,
          parentDiffs: contract.parentDiffs,
          employee: {
            id: contract.employee.id,
            userId: contract.employee.userId,
            employeeCode: contract.employee.employeeCode,
            fullName: contract.employee.fullName,
            email: contract.employee.email,
            departmentId: contract.employee.departmentId,
            piiRestricted: contract.employee.piiRestricted,
            nationalId: contract.employee.nationalId,
            bankAccount: contract.employee.bankAccount,
          },
          childContracts: contract.childContracts,
          renewalReview: contract.renewalReview
            ? {
                deptHeadDecision: contract.renewalReview.deptHeadDecision,
                deptHeadNote: contract.renewalReview.deptHeadNote,
                employeeResponse: contract.renewalReview.employeeResponse,
                employeeNote: contract.renewalReview.employeeNote,
                hrStatus: contract.renewalReview.hrStatus,
                renewedToContractId: contract.renewalReview.renewedToContractId,
              }
            : null,
          signatures: contract.signatures.map((s) => ({
            id: s.id,
            signerRole: s.signerRole,
            signerName: s.signerName,
            signatureImage: s.signatureImage,
            documentHash: s.documentHash,
            verificationCode: s.verificationCode,
            signedAt: s.signedAt.toISOString(),
          })),
          lineageSignatures: contract.lineageSignatures.map((ls) => ({
            id: ls.id,
            signerRole: ls.signerRole,
            signerName: ls.signerName,
            documentHash: ls.documentHash,
            verificationCode: ls.verificationCode,
            signedAt: ls.signedAt.toISOString(),
            contract: ls.contract,
          })),
          salaryAdjustment: contract.salaryAdjustment
            ? {
                id: contract.salaryAdjustment.id,
                requestCode: contract.salaryAdjustment.requestCode,
                proposedBaseSalary: contract.salaryAdjustment.proposedBaseSalary,
                proposedAllowance: contract.salaryAdjustment.proposedAllowance,
                signatures: contract.salaryAdjustment.signatures.map((s) => ({
                  signerRole: s.signerRole,
                  signerName: s.signerName,
                  verificationCode: s.verificationCode,
                })),
              }
            : null,
        }}
      />
    </AppShell>
  );
}
