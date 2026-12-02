import type { ContractType } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { buildContractSnapshot } from '@/core/security/crypto';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';
import { analyzeContractWithAi } from './contract-ai.service';
import {
  diffContractTerms,
  getDefaultClauses,
  parseClausesJson,
  type ContractClause,
} from './contract.domain';

export type RenewalActionInput =
  | {
      action: 'DEPT_HEAD_REVIEW';
      decision: 'APPROVE_RENEWAL' | 'RECOMMEND_TERMINATION';
      note: string;
    }
  | {
      action: 'EMPLOYEE_RESPONSE';
      response: 'AGREE_RENEWAL' | 'DECLINE_RENEWAL' | 'REQUEST_DISCUSSION';
      note: string;
    }
  | {
      action: 'HR_RENEW_WITH_EDITS';
      title: string;
      contractType: ContractType;
      position: string;
      workLocation: string;
      baseSalary: number;
      allowance: number;
      workingHours: string;
      startDate: string;
      endDate?: string | null;
      clauses?: ContractClause[];
      notes?: string | null;
      submitToDirector: boolean;
    }
  | {
      action: 'HR_CONFIRM_TERMINATION';
      note: string;
    };

export async function processRenewalAction(
  actor: SessionActor,
  contractId: string,
  payload: RenewalActionInput,
) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: { employee: { include: { department: true } }, renewalReview: true },
  });
  if (!contract) throw new Error('NOT_FOUND');

  if (contract.status !== 'ACTIVE' && contract.status !== 'EXPIRING_SOON') {
    throw new Error('INVALID_STATE');
  }

  if (payload.action === 'DEPT_HEAD_REVIEW') {
    if (actor.role !== 'DEPT_HEAD' || actor.departmentId !== contract.employee.departmentId) {
      throw new Error('FORBIDDEN');
    }

    const review = await prisma.renewalReview.upsert({
      where: { contractId: contract.id },
      update: {
        deptHeadDecision: payload.decision,
        deptHeadNote: payload.note,
        deptHeadReviewedById: actor.id,
        deptHeadReviewedAt: new Date(),
      },
      create: {
        contractId: contract.id,
        deptHeadDecision: payload.decision,
        deptHeadNote: payload.note,
        deptHeadReviewedById: actor.id,
        deptHeadReviewedAt: new Date(),
      },
    });

    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'RENEWAL_FEEDBACK',
      title: `Trưởng BP đã đánh giá ${contract.contractCode}: ${
        payload.decision === 'APPROVE_RENEWAL' ? 'Đề xuất tái ký' : 'Đề xuất chấm dứt'
      }`,
      message: `${actor.fullName} nhận xét: "${payload.note}"`,
      actionUrl: `/contracts/${contract.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'RENEWAL_DEPT_HEAD_REVIEWED',
      entityType: 'Contract',
      entityId: contract.id,
      details: { decision: payload.decision, note: payload.note },
    });

    return { renewalReview: review };
  }

  if (payload.action === 'EMPLOYEE_RESPONSE') {
    const isOwner =
      contract.employee.userId === actor.id || actor.employeeProfileId === contract.employee.id;
    if (actor.role !== 'EMPLOYEE' || !isOwner) {
      throw new Error('FORBIDDEN');
    }

    const review = await prisma.renewalReview.upsert({
      where: { contractId: contract.id },
      update: {
        employeeResponse: payload.response,
        employeeNote: payload.note,
        employeeRespondedAt: new Date(),
      },
      create: {
        contractId: contract.id,
        employeeResponse: payload.response,
        employeeNote: payload.note,
        employeeRespondedAt: new Date(),
      },
    });

    const label =
      payload.response === 'AGREE_RENEWAL'
        ? 'Đồng ý gia hạn'
        : payload.response === 'DECLINE_RENEWAL'
          ? 'Không gia hạn'
          : 'Yêu cầu trao đổi thêm';

    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'RENEWAL_FEEDBACK',
      title: `Nhân viên phản hồi gia hạn ${contract.contractCode}: ${label}`,
      message: `${contract.employee.fullName}: ${payload.note || label}`,
      actionUrl: `/contracts/${contract.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'RENEWAL_EMPLOYEE_RESPONDED',
      entityType: 'Contract',
      entityId: contract.id,
      details: { response: payload.response, note: payload.note },
    });

    return { renewalReview: review };
  }

  if (actor.role !== 'HR') throw new Error('FORBIDDEN');

  if (payload.action === 'HR_CONFIRM_TERMINATION') {
    await prisma.$transaction([
      prisma.contract.update({
        where: { id: contract.id },
        data: { status: 'TERMINATED' },
      }),
      prisma.renewalReview.upsert({
        where: { contractId: contract.id },
        update: {
          hrStatus: 'CONFIRMED_TERMINATION',
          hrConfirmedById: actor.id,
          hrConfirmedAt: new Date(),
        },
        create: {
          contractId: contract.id,
          hrStatus: 'CONFIRMED_TERMINATION',
          hrConfirmedById: actor.id,
          hrConfirmedAt: new Date(),
        },
      }),
    ]);

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'CONTRACT_TERMINATED_AT_RENEWAL',
      entityType: 'Contract',
      entityId: contract.id,
      details: { contractCode: contract.contractCode, note: payload.note },
    });

    return { ok: true, status: 'TERMINATED' };
  }

  // HR_RENEW_WITH_EDITS: Create new version (v+1) while keeping old contract & old signatures untouched
  const nextVersion = contract.version + 1;
  const startDate = new Date(payload.startDate);
  const endDate =
    payload.contractType === 'INDEFINITE' ||
    payload.contractType === 'SALARY_INCREASE' ||
    !payload.endDate
      ? null
      : new Date(payload.endDate);
  const clauses = payload.clauses?.length
    ? payload.clauses
    : payload.contractType === 'SALARY_INCREASE'
      ? getDefaultClauses('SALARY_INCREASE')
      : parseClausesJson(contract.clausesJson).length
        ? parseClausesJson(contract.clausesJson)
        : getDefaultClauses(payload.contractType);
  const clausesJson = JSON.stringify(clauses);

  const diffs = diffContractTerms(contract, {
    title: payload.title,
    contractType: payload.contractType,
    position: payload.position,
    departmentName: contract.departmentName,
    workLocation: payload.workLocation,
    baseSalary: payload.baseSalary,
    allowance: payload.allowance,
    startDate,
    endDate,
    clausesJson,
  });

  const aiReview = await analyzeContractWithAi({
    title: payload.title,
    contractType: payload.contractType,
    position: payload.position,
    baseSalary: payload.baseSalary,
    allowance: payload.allowance,
    startDate,
    endDate,
    clausesJson,
    diffs,
  });

  const snap = payload.submitToDirector
    ? buildContractSnapshot({
        contractCode: contract.contractCode,
        version: nextVersion,
        parentContractId: contract.id,
        employeeId: contract.employee.id,
        employeeName: contract.employee.fullName,
        employeeCode: contract.employee.employeeCode,
        title: payload.title,
        contractType: payload.contractType,
        position: payload.position,
        departmentName: contract.departmentName,
        workLocation: payload.workLocation,
        baseSalary: payload.baseSalary,
        allowance: payload.allowance,
        workingHours: payload.workingHours,
        startDate: startDate.toISOString(),
        endDate: endDate ? endDate.toISOString() : null,
        clauses,
        notes: payload.notes ?? null,
      })
    : null;

  const newStatus = payload.submitToDirector ? 'PENDING_DIRECTOR' : 'DRAFT';

  const renewedContract = await prisma.contract.create({
    data: {
      contractCode: contract.contractCode,
      version: nextVersion,
      parentContractId: contract.id,
      templateId: contract.templateId,
      employeeId: contract.employeeId,
      createdById: actor.id,
      title: payload.title,
      contractType: payload.contractType,
      status: newStatus,
      position: payload.position,
      departmentName: contract.departmentName,
      workLocation: payload.workLocation,
      baseSalary: payload.baseSalary,
      allowance: payload.allowance,
      workingHours: payload.workingHours,
      startDate,
      endDate,
      clausesJson,
      notes: payload.notes ?? null,
      contentSnapshot: snap?.snapshot ?? null,
      sha256Hash: snap?.sha256Hash ?? null,
      lockedAt: payload.submitToDirector ? new Date() : null,
      aiReviewJson: JSON.stringify(aiReview),
    },
  });

  await prisma.$transaction([
    prisma.contract.update({
      where: { id: contract.id },
      data: { status: 'RENEWED' },
    }),
    prisma.renewalReview.upsert({
      where: { contractId: contract.id },
      update: {
        hrStatus: 'CONFIRMED_RENEWAL',
        hrConfirmedById: actor.id,
        hrConfirmedAt: new Date(),
        renewedToContractId: renewedContract.id,
      },
      create: {
        contractId: contract.id,
        hrStatus: 'CONFIRMED_RENEWAL',
        hrConfirmedById: actor.id,
        hrConfirmedAt: new Date(),
        renewedToContractId: renewedContract.id,
      },
    }),
  ]);

  if (payload.submitToDirector) {
    await createDeduplicatedNotification({
      recipientRole: 'DIRECTOR',
      type: 'CONTRACT_PENDING_DIRECTOR',
      title: `Hợp đồng tái ký chờ ký số: ${renewedContract.contractCode} (v${renewedContract.version})`,
      message: `HR đã chỉnh sửa thông tin gia hạn cho ${contract.employee.fullName} (${diffs.length} thay đổi). Kính trình Giám đốc duyệt & ký số.`,
      actionUrl: `/contracts/${renewedContract.id}`,
      dedupeKey: `PENDING_DIRECTOR:${renewedContract.id}:v${renewedContract.version}`,
    });
  }

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_RENEWED_WITH_EDITS',
    entityType: 'Contract',
    entityId: renewedContract.id,
    details: {
      contractCode: renewedContract.contractCode,
      fromVersion: contract.version,
      toVersion: nextVersion,
      parentContractId: contract.id,
      changedFields: diffs.map((d) => d.field),
    },
  });

  return { contract: renewedContract, diffs };
}
