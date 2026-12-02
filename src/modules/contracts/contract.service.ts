import type { ContractType } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { buildContractSnapshot, generateVerificationCode } from '@/core/security/crypto';
import {
  canAccessEmployeeRecord,
  canCreateOrEditContract,
  sanitizeEmployeeForActor,
  type SessionActor,
} from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';
import { getLineageSignaturesForContract } from '@/modules/signatures/signature.service';
import { analyzeContractWithAi } from './contract-ai.service';
import {
  canMutateContractInPlace,
  computeDaysUntilExpiry,
  diffContractTerms,
  getDefaultClauses,
  getMilestoneBucket,
  parseClausesJson,
  type ContractClause,
} from './contract.domain';

export async function listContractsForActor(actor: SessionActor) {
  const where =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? {}
      : actor.role === 'DEPT_HEAD'
        ? { employee: { departmentId: actor.departmentId ?? '__NONE__' } }
        : {
            employee: {
              OR: [
                { userId: actor.id },
                ...(actor.employeeProfileId ? [{ id: actor.employeeProfileId }] : []),
              ],
            },
          };

  const contracts = await prisma.contract.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          email: true,
          departmentId: true,
          position: true,
          onboardingStatus: true,
        },
      },
      renewalReview: true,
      signatures: {
        orderBy: { signedAt: 'asc' },
        select: { id: true, signerName: true, signerRole: true, signedAt: true, verificationCode: true },
      },
    },
    orderBy: [{ updatedAt: 'desc' }],
  });

  const now = new Date();
  return contracts.map((c) => {
    const daysUntilExpiry = computeDaysUntilExpiry(c.endDate, now);
    const milestoneBucket =
      c.status === 'ACTIVE' || c.status === 'EXPIRING_SOON'
        ? getMilestoneBucket(daysUntilExpiry)
        : null;
    return { ...c, daysUntilExpiry, milestoneBucket };
  });
}

export async function getContractDetailForActor(actor: SessionActor, id: string) {
  const contract = await prisma.contract.findUnique({
    where: { id },
    include: {
      employee: { include: { department: true } },
      template: { select: { id: true, code: true, name: true, version: true } },
      createdBy: { select: { id: true, fullName: true, title: true } },
      parentContract: true,
      childContracts: {
        select: { id: true, contractCode: true, version: true, status: true, createdAt: true },
        orderBy: { version: 'desc' },
      },
      renewalReview: true,
      signatures: { orderBy: { signedAt: 'asc' } },
      salaryAdjustment: {
        include: {
          signatures: { orderBy: { signedAt: 'asc' } },
        },
      },
    },
  });

  if (!contract) return null;
  if (!canAccessEmployeeRecord(actor, contract.employee)) {
    throw new Error('FORBIDDEN');
  }

  const [lineageSignatures] = await Promise.all([
    getLineageSignaturesForContract(contract.contractCode),
  ]);

  const daysUntilExpiry = computeDaysUntilExpiry(contract.endDate);
  const milestoneBucket =
    contract.status === 'ACTIVE' || contract.status === 'EXPIRING_SOON'
      ? getMilestoneBucket(daysUntilExpiry)
      : null;
  const parentDiffs = contract.parentContract
    ? diffContractTerms(contract.parentContract, contract)
    : [];

  return {
    ...contract,
    employee: sanitizeEmployeeForActor(actor, contract.employee),
    daysUntilExpiry,
    milestoneBucket,
    parentDiffs,
    lineageSignatures,
  };
}

export async function createContractForEmployee(
  actor: SessionActor,
  input: {
    employeeId: string;
    templateId?: string | null;
    salaryRequestId?: string | null;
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
  },
) {
  if (!canCreateOrEditContract(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const employee = await prisma.employeeProfile.findUnique({
    where: { id: input.employeeId },
    include: { department: true },
  });
  if (!employee) throw new Error('EMPLOYEE_NOT_FOUND');

  let approvedSalaryRequest: {
    id: string;
    requestCode: string;
    employeeId: string;
    status: string;
    proposedBaseSalary: number;
    proposedAllowance: number;
    signatures: Array<{ signerRole: string; signerName: string; verificationCode: string }>;
  } | null = null;

  if (input.salaryRequestId) {
    const req = await prisma.salaryAdjustmentRequest.findUnique({
      where: { id: input.salaryRequestId },
      include: {
        resultingContract: { select: { id: true } },
        signatures: {
          select: { signerRole: true, signerName: true, verificationCode: true },
        },
      },
    });
    if (!req) throw new Error('SALARY_REQUEST_NOT_FOUND');
    if (req.status !== 'APPROVED' || req.resultingContract) {
      throw new Error('SALARY_REQUEST_NOT_APPROVED');
    }
    if (req.employeeId !== employee.id) {
      throw new Error('SALARY_REQUEST_EMPLOYEE_MISMATCH');
    }
    const hasDeptHead = req.signatures.some((s) => s.signerRole === 'DEPT_HEAD');
    const hasDirector = req.signatures.some((s) => s.signerRole === 'DIRECTOR');
    if (!hasDeptHead || !hasDirector) {
      throw new Error('SALARY_REQUEST_SIGNATURES_INCOMPLETE');
    }
    if (
      input.baseSalary !== req.proposedBaseSalary ||
      input.allowance !== req.proposedAllowance
    ) {
      throw new Error('SALARY_MISMATCH_WITH_APPROVAL');
    }
    approvedSalaryRequest = req;
  }

  const template = input.templateId
    ? await prisma.contractTemplate.findUnique({ where: { id: input.templateId } })
    : null;

  const startDate = new Date(input.startDate);
  const endDate =
    input.contractType === 'INDEFINITE' || !input.endDate ? null : new Date(input.endDate);
  const clauses = input.clauses?.length
    ? input.clauses
    : template
      ? parseClausesJson(template.clausesJson)
      : getDefaultClauses(input.contractType);
  const clausesJson = JSON.stringify(clauses);

  const existingCount = await prisma.contract.count();
  const contractCode = `HDLD-${new Date().getFullYear()}-${String(existingCount + 101).padStart(3, '0')}`;

  const history = await prisma.contract.findMany({
    where: { employeeId: employee.id },
    select: {
      id: true,
      contractCode: true,
      version: true,
      contractType: true,
      status: true,
      position: true,
      baseSalary: true,
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  const aiReview = await analyzeContractWithAi({
    title: input.title,
    contractType: input.contractType,
    position: input.position,
    baseSalary: input.baseSalary,
    allowance: input.allowance,
    startDate,
    endDate,
    clausesJson,
    history,
    actorRole: actor.role,
  });

  const approvalNote = approvedSalaryRequest
    ? `[Căn cứ Tờ trình nâng lương đã duyệt: ${approvedSalaryRequest.requestCode} — ${approvedSalaryRequest.signatures
        .map((s) => `${s.signerRole}: ${s.signerName} (${s.verificationCode})`)
        .join(', ')}]`
    : null;
  const combinedNotes = [approvalNote, input.notes ?? null].filter(Boolean).join('\n') || null;

  const snap = input.submitToDirector
    ? buildContractSnapshot({
        contractCode,
        version: 1,
        parentContractId: null,
        employeeId: employee.id,
        employeeName: employee.fullName,
        employeeCode: employee.employeeCode,
        title: input.title,
        contractType: input.contractType,
        position: input.position,
        departmentName: employee.department.name,
        workLocation: input.workLocation,
        baseSalary: input.baseSalary,
        allowance: input.allowance,
        workingHours: input.workingHours,
        startDate: startDate.toISOString(),
        endDate: endDate ? endDate.toISOString() : null,
        clauses,
        notes: combinedNotes,
      })
    : null;

  const status = input.submitToDirector ? 'PENDING_DIRECTOR' : 'DRAFT';

  const created = await prisma.$transaction(async (tx) => {
    const contract = await tx.contract.create({
      data: {
        contractCode,
        version: 1,
        templateId: template?.id ?? null,
        salaryAdjustmentId: approvedSalaryRequest?.id ?? null,
        employeeId: employee.id,
        createdById: actor.id,
        title: input.title,
        contractType: input.contractType,
        status,
        position: input.position,
        departmentName: employee.department.name,
        workLocation: input.workLocation,
        baseSalary: input.baseSalary,
        allowance: input.allowance,
        workingHours: input.workingHours,
        startDate,
        endDate,
        clausesJson,
        notes: combinedNotes,
        contentSnapshot: snap?.snapshot ?? null,
        sha256Hash: snap?.sha256Hash ?? null,
        lockedAt: input.submitToDirector ? new Date() : null,
        aiReviewJson: JSON.stringify(aiReview),
      },
    });

    if (approvedSalaryRequest) {
      await tx.salaryAdjustmentRequest.update({
        where: { id: approvedSalaryRequest.id },
        data: { status: 'CONVERTED_TO_CONTRACT' },
      });
    }

    return contract;
  });

  if (
    employee.onboardingStatus === 'SUBMITTED_FOR_CONTRACT' ||
    employee.onboardingStatus === 'PENDING_PROFILE'
  ) {
    await prisma.employeeProfile.update({
      where: { id: employee.id },
      data: { onboardingStatus: 'CONTRACT_CREATED' },
    });
  }

  await prisma.notification.updateMany({
    where: { dedupeKey: `NEW_EMPLOYEE:${employee.id}` },
    data: { isRead: true },
  });

  if (input.submitToDirector) {
    await createDeduplicatedNotification({
      recipientRole: 'DIRECTOR',
      type: 'CONTRACT_PENDING_DIRECTOR',
      title: `Hợp đồng mới chờ phê duyệt & Ký số: ${created.contractCode}`,
      message: `HR đã trình hợp đồng của ${employee.fullName} (${created.position}). Vui lòng kiểm tra và ký số điện tử.`,
      actionUrl: `/contracts/${created.id}`,
      dedupeKey: `PENDING_DIRECTOR:${created.id}:v${created.version}`,
    });
  }

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: input.submitToDirector ? 'CONTRACT_CREATED_AND_SUBMITTED' : 'CONTRACT_CREATED_DRAFT',
    entityType: 'Contract',
    entityId: created.id,
    details: {
      contractCode: created.contractCode,
      templateCode: template?.code ?? null,
      employeeCode: employee.employeeCode,
      salaryRequestCode: approvedSalaryRequest?.requestCode ?? null,
      status,
      sha256Hash: snap?.sha256Hash ?? null,
    },
  });

  if (approvedSalaryRequest) {
    await prisma.notification.updateMany({
      where: { dedupeKey: `SALARY_APPROVED_HR:${approvedSalaryRequest.id}` },
      data: { isRead: true },
    });
  }

  return created;
}

export async function updateDraftContract(
  actor: SessionActor,
  id: string,
  input: {
    title?: string;
    contractType?: ContractType;
    position?: string;
    workLocation?: string;
    baseSalary?: number;
    allowance?: number;
    workingHours?: string;
    startDate?: string;
    endDate?: string | null;
    clauses?: ContractClause[];
    notes?: string | null;
  },
) {
  if (!canCreateOrEditContract(actor.role)) throw new Error('FORBIDDEN');
  const contract = await prisma.contract.findUnique({ where: { id } });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canMutateContractInPlace(contract.status)) throw new Error('LOCKED');

  const nextType = input.contractType ?? contract.contractType;
  const nextEndDate =
    nextType === 'INDEFINITE'
      ? null
      : input.endDate !== undefined
        ? input.endDate
          ? new Date(input.endDate)
          : null
        : contract.endDate;

  const updated = await prisma.contract.update({
    where: { id },
    data: {
      ...(input.title ? { title: input.title } : {}),
      ...(input.contractType ? { contractType: input.contractType } : {}),
      ...(input.position ? { position: input.position } : {}),
      ...(input.workLocation ? { workLocation: input.workLocation } : {}),
      ...(input.baseSalary !== undefined ? { baseSalary: input.baseSalary } : {}),
      ...(input.allowance !== undefined ? { allowance: input.allowance } : {}),
      ...(input.workingHours ? { workingHours: input.workingHours } : {}),
      ...(input.startDate ? { startDate: new Date(input.startDate) } : {}),
      endDate: nextEndDate,
      ...(input.clauses ? { clausesJson: JSON.stringify(input.clauses) } : {}),
      ...(input.notes !== undefined ? { notes: input.notes } : {}),
    },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_DRAFT_UPDATED',
    entityType: 'Contract',
    entityId: updated.id,
    details: { contractCode: updated.contractCode, version: updated.version },
  });

  return updated;
}

export async function submitContractToDirector(actor: SessionActor, id: string) {
  if (!canCreateOrEditContract(actor.role)) throw new Error('FORBIDDEN');

  const contract = await prisma.contract.findUnique({
    where: { id },
    include: { employee: true },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canMutateContractInPlace(contract.status)) throw new Error('LOCKED');

  const { snapshot, sha256Hash } = buildContractSnapshot({
    contractCode: contract.contractCode,
    version: contract.version,
    parentContractId: contract.parentContractId,
    employeeId: contract.employee.id,
    employeeName: contract.employee.fullName,
    employeeCode: contract.employee.employeeCode,
    title: contract.title,
    contractType: contract.contractType,
    position: contract.position,
    departmentName: contract.departmentName,
    workLocation: contract.workLocation,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    workingHours: contract.workingHours,
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate ? contract.endDate.toISOString() : null,
    clauses: parseClausesJson(contract.clausesJson),
    notes: contract.notes ?? null,
  });

  const updated = await prisma.contract.update({
    where: { id },
    data: {
      status: 'PENDING_DIRECTOR',
      contentSnapshot: snapshot,
      sha256Hash,
      lockedAt: new Date(),
    },
  });

  await createDeduplicatedNotification({
    recipientRole: 'DIRECTOR',
    type: 'CONTRACT_PENDING_DIRECTOR',
    title: `Hợp đồng chờ Giám đốc phê duyệt & ký số: ${updated.contractCode} (v${updated.version})`,
    message: `${contract.employee.fullName} - ${updated.position}. SHA-256 đã khóa: ${sha256Hash.slice(0, 12)}...`,
    actionUrl: `/contracts/${updated.id}`,
    dedupeKey: `PENDING_DIRECTOR:${updated.id}:v${updated.version}`,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_SUBMITTED_TO_DIRECTOR',
    entityType: 'Contract',
    entityId: updated.id,
    details: { contractCode: updated.contractCode, version: updated.version, sha256Hash },
  });

  return updated;
}

export async function runContractAiReview(actor: SessionActor, id: string) {
  const contract = await prisma.contract.findUnique({
    where: { id },
    include: { employee: true, parentContract: true },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) throw new Error('FORBIDDEN');

  const diffs = contract.parentContract
    ? diffContractTerms(contract.parentContract, contract)
    : undefined;

  const history = await prisma.contract.findMany({
    where: { employeeId: contract.employeeId, NOT: { id: contract.id } },
    select: {
      id: true,
      contractCode: true,
      version: true,
      contractType: true,
      status: true,
      position: true,
      baseSalary: true,
    },
    orderBy: [{ createdAt: 'desc' }],
  });

  const review = await analyzeContractWithAi({
    title: contract.title,
    contractType: contract.contractType,
    position: contract.position,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    startDate: contract.startDate,
    endDate: contract.endDate,
    clausesJson: contract.clausesJson,
    diffs,
    history,
    actorRole: actor.role,
  });

  await prisma.contract.update({
    where: { id },
    data: { aiReviewJson: JSON.stringify(review) },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_AI_REVIEWED',
    entityType: 'Contract',
    entityId: contract.id,
    details: {
      provider: review.provider,
      overallScore: review.overallScore,
      overallRisk: review.overallRisk,
    },
  });

  return review;
}

export async function signOrRejectContract(
  actor: SessionActor,
  id: string,
  input: {
    decision: 'APPROVE_AND_SIGN' | 'REJECT' | 'EMPLOYEE_SIGN';
    signatureImage?: string;
    comment?: string;
    activateImmediately?: boolean;
    ipAddress: string;
    userAgent: string;
  },
) {
  const contract = await prisma.contract.findUnique({
    where: { id },
    include: { employee: true },
  });
  if (!contract) throw new Error('NOT_FOUND');

  const { snapshot, sha256Hash } = buildContractSnapshot({
    contractCode: contract.contractCode,
    version: contract.version,
    parentContractId: contract.parentContractId,
    employeeId: contract.employee.id,
    employeeName: contract.employee.fullName,
    employeeCode: contract.employee.employeeCode,
    title: contract.title,
    contractType: contract.contractType,
    position: contract.position,
    departmentName: contract.departmentName,
    workLocation: contract.workLocation,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    workingHours: contract.workingHours,
    startDate: contract.startDate.toISOString(),
    endDate: contract.endDate ? contract.endDate.toISOString() : null,
    clauses: parseClausesJson(contract.clausesJson),
    notes: contract.notes ?? null,
  });

  if (contract.sha256Hash && contract.sha256Hash !== sha256Hash) {
    throw new Error('HASH_MISMATCH');
  }

  if (input.decision === 'REJECT') {
    if (actor.role !== 'DIRECTOR') throw new Error('FORBIDDEN');
    if (contract.status !== 'PENDING_DIRECTOR') throw new Error('INVALID_STATE');

    const rejected = await prisma.contract.update({
      where: { id },
      data: {
        status: 'REJECTED',
        notes: input.comment
          ? `${contract.notes ? `${contract.notes}\n` : ''}[Giám đốc từ chối]: ${input.comment}`
          : contract.notes,
      },
    });

    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'CONTRACT_REJECTED',
      title: `Giám đốc trả lại hợp đồng ${contract.contractCode}`,
      message: input.comment || 'Giám đốc yêu cầu HR kiểm tra và chỉnh sửa lại trước khi ký số.',
      actionUrl: `/contracts/${contract.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'CONTRACT_REJECTED_BY_DIRECTOR',
      entityType: 'Contract',
      entityId: contract.id,
      details: { comment: input.comment ?? '' },
    });

    return { contract: rejected };
  }

  if (input.decision === 'APPROVE_AND_SIGN') {
    if (actor.role !== 'DIRECTOR') throw new Error('FORBIDDEN');
    if (contract.status !== 'PENDING_DIRECTOR') throw new Error('INVALID_STATE');
    if (!input.signatureImage) throw new Error('SIGNATURE_REQUIRED');

    const verificationCode = generateVerificationCode();
    const nextStatus =
      input.activateImmediately || !contract.employee.userId ? 'ACTIVE' : 'PENDING_EMPLOYEE';

    const [signature, updated] = await prisma.$transaction([
      prisma.signatureRecord.create({
        data: {
          contractId: contract.id,
          signerId: actor.id,
          signerRole: 'DIRECTOR',
          signerName: actor.fullName,
          signatureImage: input.signatureImage,
          documentHash: sha256Hash,
          verificationCode,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      }),
      prisma.contract.update({
        where: { id },
        data: {
          status: nextStatus,
          contentSnapshot: snapshot,
          sha256Hash,
          lockedAt: contract.lockedAt ?? new Date(),
        },
      }),
    ]);

    if (nextStatus === 'ACTIVE') {
      await prisma.employeeProfile.update({
        where: { id: contract.employeeId },
        data: { onboardingStatus: 'ACTIVE' },
      });
    } else if (contract.employee.userId) {
      await createDeduplicatedNotification({
        recipientRole: 'EMPLOYEE',
        recipientUserId: contract.employee.userId,
        type: 'CONTRACT_SIGNED',
        title: `Giám đốc đã ký số hợp đồng ${contract.contractCode}`,
        message: 'Vui lòng kiểm tra nội dung và ký xác nhận để hợp đồng chính thức có hiệu lực.',
        actionUrl: `/contracts/${contract.id}`,
      });
    }

    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'CONTRACT_SIGNED',
      title: `Giám đốc đã ký số ${contract.contractCode} (${verificationCode})`,
      message:
        nextStatus === 'ACTIVE'
          ? 'Hợp đồng đã chính thức có hiệu lực và lưu SHA-256.'
          : 'Đang chờ nhân viên ký xác nhận hoàn tất.',
      actionUrl: `/contracts/${contract.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'CONTRACT_SIGNED_BY_DIRECTOR',
      entityType: 'Contract',
      entityId: contract.id,
      details: { sha256Hash, verificationCode, nextStatus },
    });

    return { contract: updated, signature };
  }

  // EMPLOYEE_SIGN
  const isOwner =
    contract.employee.userId === actor.id || actor.employeeProfileId === contract.employee.id;
  if (actor.role !== 'EMPLOYEE' || !isOwner) throw new Error('FORBIDDEN');
  if (contract.status !== 'PENDING_EMPLOYEE') throw new Error('INVALID_STATE');
  if (!input.signatureImage) throw new Error('SIGNATURE_REQUIRED');

  const verificationCode = generateVerificationCode();
  const [signature, updated] = await prisma.$transaction([
    prisma.signatureRecord.create({
      data: {
        contractId: contract.id,
        signerId: actor.id,
        signerRole: 'EMPLOYEE',
        signerName: actor.fullName,
        signatureImage: input.signatureImage,
        documentHash: sha256Hash,
        verificationCode,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    }),
    prisma.contract.update({
      where: { id },
      data: { status: 'ACTIVE' },
    }),
    prisma.employeeProfile.update({
      where: { id: contract.employeeId },
      data: { onboardingStatus: 'ACTIVE' },
    }),
  ]);

  await createDeduplicatedNotification({
    recipientRole: 'HR',
    type: 'CONTRACT_SIGNED',
    title: `Hoàn tất ký 2 bên: ${contract.contractCode}`,
    message: `${contract.employee.fullName} đã ký xác nhận. Hợp đồng chính thức có hiệu lực.`,
    actionUrl: `/contracts/${contract.id}`,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_SIGNED_BY_EMPLOYEE',
    entityType: 'Contract',
    entityId: contract.id,
    details: { sha256Hash, verificationCode },
  });

  return { contract: updated, signature };
}

export async function runExpirationScan(now = new Date()) {
  const candidates = await prisma.contract.findMany({
    where: {
      status: { in: ['ACTIVE', 'EXPIRING_SOON'] },
      endDate: { not: null },
    },
    include: {
      employee: { include: { department: true } },
      renewalReview: true,
    },
  });

  let notificationsCreated = 0;
  let expiringContracts = 0;

  for (const contract of candidates) {
    const days = computeDaysUntilExpiry(contract.endDate, now);
    const milestone = getMilestoneBucket(days);
    if (milestone === null) continue;

    expiringContracts += 1;

    if (contract.status === 'ACTIVE') {
      await prisma.contract.update({
        where: { id: contract.id },
        data: { status: 'EXPIRING_SOON' },
      });
    }

    if (!contract.renewalReview) {
      await prisma.renewalReview.create({
        data: { contractId: contract.id, milestoneDays: milestone },
      });
    } else if (contract.renewalReview.milestoneDays !== milestone) {
      await prisma.renewalReview.update({
        where: { id: contract.renewalReview.id },
        data: { milestoneDays: milestone },
      });
    }

    const urgencyLabel =
      milestone === 3 ? 'KHẨN CẤP (≤ 3 ngày)' : milestone === 30 ? 'Mốc 30 ngày' : 'Mốc 45 ngày';
    const typeCode = milestone === 3 ? 'EXPIRY_3D' : milestone === 30 ? 'EXPIRY_30D' : 'EXPIRY_45D';

    const deptHead = await prisma.user.findFirst({
      where: { role: 'DEPT_HEAD', departmentId: contract.employee.departmentId },
      select: { id: true },
    });

    const targets: Array<{
      role: 'HR' | 'DEPT_HEAD' | 'EMPLOYEE';
      userId: string | null;
      title: string;
      message: string;
    }> = [
      {
        role: 'HR',
        userId: null,
        title: `[${urgencyLabel}] Hợp đồng ${contract.contractCode} sắp hết hạn`,
        message: `Hợp đồng của ${contract.employee.fullName} (${contract.departmentName}) còn ${days} ngày. Vui lòng theo dõi đánh giá và xác nhận tái ký.`,
      },
      {
        role: 'DEPT_HEAD',
        userId: deptHead?.id ?? null,
        title: `[${urgencyLabel}] Cần đánh giá tái ký cho ${contract.employee.fullName}`,
        message: `Hợp đồng ${contract.contractCode} còn ${days} ngày hết hạn. Vui lòng đánh giá tái ký hoặc đề xuất chấm dứt HĐLĐ.`,
      },
    ];

    if (contract.employee.userId) {
      targets.push({
        role: 'EMPLOYEE',
        userId: contract.employee.userId,
        title: `[${urgencyLabel}] Phản hồi gia hạn hợp đồng ${contract.contractCode}`,
        message: `Hợp đồng của bạn còn ${days} ngày hết hạn. Vui lòng xác nhận nguyện vọng gia hạn để HR xử lý kịp thời.`,
      });
    }

    for (const target of targets) {
      const created = await createDeduplicatedNotification({
        recipientRole: target.role,
        recipientUserId: target.userId,
        type: typeCode,
        milestoneDays: milestone,
        title: target.title,
        message: target.message,
        actionUrl: `/contracts/${contract.id}`,
        dedupeKey: `${typeCode}:${contract.id}:${target.role}:${target.userId ?? 'ALL'}`,
      });
      if (created) notificationsCreated += 1;
    }
  }

  return { scanned: candidates.length, notificationsCreated, expiringContracts };
}
