import { prisma } from '@/core/db/prisma';
import { callGeminiJson } from '@/core/ai/gemini-client';
import { buildSalaryProposalSnapshot, generateVerificationCode } from '@/core/security/crypto';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { formatCurrencyVnd } from '@/modules/contracts/contract.domain';
import { createDeduplicatedNotification } from '@/modules/notifications/notification.service';

export interface SalaryAiAdvisoryResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  increasePercent: number;
  monthlyDelta: number;
  annualEmployerCostDelta: number;
  budgetRisk: 'LOW' | 'MEDIUM' | 'HIGH';
  summary: string;
  directorChecklist: string[];
}

export async function generateSalaryAdvisory(input: {
  departmentName: string;
  currentPosition: string;
  proposedPosition: string;
  currentBaseSalary: number;
  proposedBaseSalary: number;
  currentAllowance: number;
  proposedAllowance: number;
  reason: string;
  actorRole: SessionActor['role'];
}): Promise<SalaryAiAdvisoryResult> {
  const currentTotal = input.currentBaseSalary + input.currentAllowance;
  const proposedTotal = input.proposedBaseSalary + input.proposedAllowance;
  const monthlyDelta = proposedTotal - currentTotal;
  const increasePercent =
    currentTotal > 0 ? Number(((monthlyDelta / currentTotal) * 100).toFixed(1)) : 100;
  // ~21.5% employer social/health/unemployment insurance burden on base salary delta
  const baseDelta = Math.max(0, input.proposedBaseSalary - input.currentBaseSalary);
  const annualEmployerCostDelta = Math.round(monthlyDelta * 12 + baseDelta * 0.215 * 12);

  const budgetRisk: 'LOW' | 'MEDIUM' | 'HIGH' =
    increasePercent > 25 || monthlyDelta < 0
      ? 'HIGH'
      : increasePercent > 15
        ? 'MEDIUM'
        : 'LOW';

  const fallbackChecklist = [
    `Tỷ lệ điều chỉnh tổng thu nhập: ${increasePercent >= 0 ? '+' : ''}${increasePercent}% (${formatCurrencyVnd(monthlyDelta)}/tháng).`,
    `Tác động ngân sách năm (ước tính gồm 21.5% BHXH DN): ${formatCurrencyVnd(annualEmployerCostDelta)}/năm.`,
    input.proposedPosition !== input.currentPosition
      ? `Thay đổi chức danh (${input.currentPosition} → ${input.proposedPosition}): cần lập Phụ lục / Hợp đồng mới sau khi Giám đốc duyệt.`
      : 'Giữ nguyên chức danh — tạo Phụ lục Tăng lương hoặc tái ký v+1 gắn mã tờ trình đã duyệt.',
  ];

  const fallbackSummary =
    budgetRisk === 'HIGH'
      ? `Mức đề xuất tăng ${increasePercent}% vượt ngưỡng thông lệ 25%/năm — Giám đốc cần rà soát kỹ KPI và quỹ lương phòng ${input.departmentName}.`
      : budgetRisk === 'MEDIUM'
        ? `Mức tăng ${increasePercent}% nằm trong biên độ khá (15–25%), cần Trưởng phòng xác nhận hiệu suất trước khi Giám đốc chốt ngân sách.`
        : `Mức điều chỉnh ${increasePercent}% nằm trong biên độ ngân sách chuẩn (<=15%).`;

  const ai = await callGeminiJson<{
    summary?: string;
    directorChecklist?: string[];
  }>(
    `Bạn là Giám đốc Tài chính / C&B AI Advisor của hệ thống Smart Contract AI (chỉ tư vấn, không tự quyết).
Phân tích ngắn gọn đề xuất điều chỉnh thu nhập bằng tiếng Việt (tối đa 3 ý checklist, không nhắc lại PII):
- Phòng ban: ${input.departmentName}
- Chức danh hiện tại -> đề xuất: ${input.currentPosition} -> ${input.proposedPosition}
- Thu nhập hiện tại: ${formatCurrencyVnd(currentTotal)} (Lương CB ${formatCurrencyVnd(input.currentBaseSalary)}, Phụ cấp ${formatCurrencyVnd(input.currentAllowance)})
- Thu nhập đề xuất: ${formatCurrencyVnd(proposedTotal)} (Lương CB ${formatCurrencyVnd(input.proposedBaseSalary)}, Phụ cấp ${formatCurrencyVnd(input.proposedAllowance)})
- Mức tăng: ${increasePercent}% (${formatCurrencyVnd(monthlyDelta)}/tháng), chi phí DN/năm: ${formatCurrencyVnd(annualEmployerCostDelta)}
- Lý do đề xuất: ${input.reason.slice(0, 300)}

Trả về JSON: { "summary": string, "directorChecklist": string[] }`,
    9000,
    { feature: 'salary-advisory', actorRole: input.actorRole },
  );

  return {
    advisoryOnly: true,
    provider: ai?.summary ? 'gemini' : 'rule-engine',
    increasePercent,
    monthlyDelta,
    annualEmployerCostDelta,
    budgetRisk,
    summary: ai?.summary?.trim() || fallbackSummary,
    directorChecklist:
      Array.isArray(ai?.directorChecklist) && ai.directorChecklist.length > 0
        ? ai.directorChecklist.slice(0, 4)
        : fallbackChecklist,
  };
}

export async function listSalaryRequestsForActor(actor: SessionActor) {
  const where =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? {}
      : actor.role === 'DEPT_HEAD'
        ? { departmentId: actor.departmentId ?? '__NONE__' }
        : {
            employee: {
              OR: [
                { userId: actor.id },
                ...(actor.employeeProfileId ? [{ id: actor.employeeProfileId }] : []),
              ],
            },
            status: { in: ['APPROVED' as const, 'CONVERTED_TO_CONTRACT' as const] },
          };

  return prisma.salaryAdjustmentRequest.findMany({
    where,
    include: {
      employee: {
        select: {
          id: true,
          employeeCode: true,
          fullName: true,
          position: true,
          departmentId: true,
          userId: true,
        },
      },
      department: { select: { id: true, code: true, name: true } },
      createdBy: { select: { id: true, fullName: true, role: true } },
      sourceContract: { select: { id: true, contractCode: true, version: true, status: true } },
      resultingContract: { select: { id: true, contractCode: true, version: true, status: true } },
      signatures: { orderBy: { signedAt: 'asc' } },
    },
    orderBy: [{ createdAt: 'desc' }],
  });
}

export async function listSalaryFormCandidatesForActor(actor: SessionActor) {
  if (actor.role !== 'HR' && actor.role !== 'DEPT_HEAD') {
    return [];
  }

  const where =
    actor.role === 'DEPT_HEAD' ? { departmentId: actor.departmentId ?? '__NONE__' } : {};

  const employees = await prisma.employeeProfile.findMany({
    where,
    include: {
      department: { select: { id: true, name: true } },
      contracts: {
        where: { status: { in: ['ACTIVE', 'EXPIRING_SOON'] } },
        orderBy: [{ updatedAt: 'desc' }],
        take: 1,
        select: {
          id: true,
          contractCode: true,
          version: true,
          position: true,
          baseSalary: true,
          allowance: true,
        },
      },
    },
    orderBy: [{ fullName: 'asc' }],
  });

  return employees.map((e) => {
    const activeContract = e.contracts[0] ?? null;
    return {
      id: e.id,
      employeeCode: e.employeeCode,
      fullName: e.fullName,
      departmentId: e.departmentId,
      departmentName: e.department.name,
      currentPosition: activeContract?.position ?? e.position,
      currentBaseSalary: activeContract?.baseSalary ?? 20_000_000,
      currentAllowance: activeContract?.allowance ?? 0,
      sourceContractId: activeContract?.id ?? null,
      sourceContractCode: activeContract
        ? `${activeContract.contractCode} (v${activeContract.version})`
        : null,
    };
  });
}

export async function getSalaryRequestForActor(actor: SessionActor, id: string) {
  const req = await prisma.salaryAdjustmentRequest.findUnique({
    where: { id },
    include: {
      employee: {
        select: {
          id: true,
          userId: true,
          employeeCode: true,
          fullName: true,
          position: true,
          departmentId: true,
        },
      },
      department: { select: { id: true, code: true, name: true } },
      createdBy: { select: { id: true, fullName: true, role: true } },
      sourceContract: { select: { id: true, contractCode: true, version: true, status: true } },
      resultingContract: { select: { id: true, contractCode: true, version: true, status: true } },
      signatures: { orderBy: { signedAt: 'asc' } },
    },
  });

  if (!req) return null;

  if (actor.role === 'HR' || actor.role === 'DIRECTOR') {
    return req;
  }
  if (actor.role === 'DEPT_HEAD') {
    if (actor.departmentId !== req.departmentId) throw new Error('FORBIDDEN');
    return req;
  }
  const isOwner =
    req.employee.userId === actor.id || actor.employeeProfileId === req.employee.id;
  if (!isOwner || (req.status !== 'APPROVED' && req.status !== 'CONVERTED_TO_CONTRACT')) {
    throw new Error('FORBIDDEN');
  }
  return req;
}

export async function createSalaryRequest(
  actor: SessionActor,
  input: {
    employeeId: string;
    proposedBaseSalary: number;
    proposedAllowance: number;
    proposedPosition?: string;
    effectiveDate: string;
    reason: string;
    signatureImage?: string;
    ipAddress: string;
    userAgent: string;
  },
) {
  if (actor.role !== 'HR' && actor.role !== 'DEPT_HEAD') {
    throw new Error('FORBIDDEN');
  }

  const employee = await prisma.employeeProfile.findUnique({
    where: { id: input.employeeId },
    include: {
      department: true,
      contracts: {
        where: { status: { in: ['ACTIVE', 'EXPIRING_SOON'] } },
        orderBy: [{ updatedAt: 'desc' }],
        take: 1,
      },
    },
  });
  if (!employee) throw new Error('EMPLOYEE_NOT_FOUND');

  if (actor.role === 'DEPT_HEAD' && actor.departmentId !== employee.departmentId) {
    throw new Error('FORBIDDEN');
  }

  const sourceContract = employee.contracts[0] ?? null;
  const currentBaseSalary = sourceContract?.baseSalary ?? 20_000_000;
  const currentAllowance = sourceContract?.allowance ?? 0;
  const currentPosition = sourceContract?.position ?? employee.position;
  const proposedPosition = input.proposedPosition?.trim() || currentPosition;
  const effectiveDate = new Date(input.effectiveDate);

  const count = await prisma.salaryAdjustmentRequest.count();
  const suffix = String(Date.now()).slice(-3);
  const requestCode = `SLR-${new Date().getFullYear()}-${String(count + 101).padStart(3, '0')}-${suffix}`;

  const { snapshot, sha256Hash } = buildSalaryProposalSnapshot({
    requestCode,
    employeeId: employee.id,
    employeeCode: employee.employeeCode,
    departmentId: employee.departmentId,
    sourceContractId: sourceContract?.id ?? null,
    currentBaseSalary,
    currentAllowance,
    proposedBaseSalary: input.proposedBaseSalary,
    proposedAllowance: input.proposedAllowance,
    currentPosition,
    proposedPosition,
    effectiveDate: effectiveDate.toISOString().slice(0, 10),
    reason: input.reason.trim(),
  });

  const advisory = await generateSalaryAdvisory({
    departmentName: employee.department.name,
    currentPosition,
    proposedPosition,
    currentBaseSalary,
    proposedBaseSalary: input.proposedBaseSalary,
    currentAllowance,
    proposedAllowance: input.proposedAllowance,
    reason: input.reason.trim(),
    actorRole: actor.role,
  });

  const deptHeadSignedAtCreate = actor.role === 'DEPT_HEAD' && Boolean(input.signatureImage);
  const status = deptHeadSignedAtCreate ? 'PENDING_DIRECTOR' : 'PENDING_DEPT_HEAD';

  const created = await prisma.$transaction(async (tx) => {
    const req = await tx.salaryAdjustmentRequest.create({
      data: {
        requestCode,
        employeeId: employee.id,
        sourceContractId: sourceContract?.id ?? null,
        createdById: actor.id,
        departmentId: employee.departmentId,
        status,
        currentBaseSalary,
        currentAllowance,
        proposedBaseSalary: input.proposedBaseSalary,
        proposedAllowance: input.proposedAllowance,
        currentPosition,
        proposedPosition,
        effectiveDate,
        reason: input.reason.trim(),
        aiAdvisoryJson: JSON.stringify(advisory),
        contentSnapshot: snapshot,
        sha256Hash,
      },
    });

    if (deptHeadSignedAtCreate && input.signatureImage) {
      await tx.salaryAdjustmentSignature.create({
        data: {
          salaryRequestId: req.id,
          signerId: actor.id,
          signerRole: 'DEPT_HEAD',
          signerName: actor.fullName,
          signatureImage: input.signatureImage,
          documentHash: sha256Hash,
          verificationCode: generateVerificationCode(),
          comment: 'Trưởng bộ phận lập và ký đề xuất nâng lương',
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      });
    }

    return req;
  });

  if (deptHeadSignedAtCreate) {
    await createDeduplicatedNotification({
      recipientRole: 'DIRECTOR',
      type: 'SALARY_PENDING_DIRECTOR',
      title: `Tờ trình nâng lương chờ Giám đốc ký duyệt: ${created.requestCode}`,
      message: `${actor.fullName} (Trưởng bộ phận ${employee.department.name}) đã ký đề xuất nâng lương cho ${employee.fullName} lên ${formatCurrencyVnd(input.proposedBaseSalary)}.`,
      actionUrl: `/salary-requests?highlight=${created.id}`,
      dedupeKey: `SALARY_DIRECTOR:${created.id}`,
    });
  } else {
    await createDeduplicatedNotification({
      recipientRole: 'DEPT_HEAD',
      type: 'SALARY_PENDING_DEPT_HEAD',
      title: `Đề xuất nâng lương chờ Trưởng phòng ký: ${created.requestCode}`,
      message: `HR đã gửi tờ trình điều chỉnh lương cho ${employee.fullName} (${formatCurrencyVnd(currentBaseSalary)} → ${formatCurrencyVnd(input.proposedBaseSalary)}).`,
      actionUrl: `/salary-requests?highlight=${created.id}`,
      dedupeKey: `SALARY_DEPT:${created.id}`,
    });
  }

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: deptHeadSignedAtCreate
      ? 'SALARY_REQUEST_CREATED_AND_DEPT_SIGNED'
      : 'SALARY_REQUEST_CREATED',
    entityType: 'SalaryAdjustmentRequest',
    entityId: created.id,
    details: {
      requestCode: created.requestCode,
      employeeCode: employee.employeeCode,
      currentBaseSalary,
      proposedBaseSalary: input.proposedBaseSalary,
      status,
      sha256Hash,
    },
  });

  return created;
}

export async function signOrRejectSalaryRequest(
  actor: SessionActor,
  id: string,
  input: {
    decision: 'DEPT_HEAD_APPROVE' | 'DIRECTOR_APPROVE' | 'REJECT';
    signatureImage?: string;
    comment?: string;
    ipAddress: string;
    userAgent: string;
  },
) {
  const req = await prisma.salaryAdjustmentRequest.findUnique({
    where: { id },
    include: {
      employee: true,
      department: true,
      signatures: true,
    },
  });

  if (!req) throw new Error('NOT_FOUND');

  const { sha256Hash } = buildSalaryProposalSnapshot({
    requestCode: req.requestCode,
    employeeId: req.employeeId,
    employeeCode: req.employee.employeeCode,
    departmentId: req.departmentId,
    sourceContractId: req.sourceContractId ?? null,
    currentBaseSalary: req.currentBaseSalary,
    currentAllowance: req.currentAllowance,
    proposedBaseSalary: req.proposedBaseSalary,
    proposedAllowance: req.proposedAllowance,
    currentPosition: req.currentPosition,
    proposedPosition: req.proposedPosition,
    effectiveDate: req.effectiveDate.toISOString().slice(0, 10),
    reason: req.reason,
  });

  if (sha256Hash !== req.sha256Hash) {
    throw new Error('HASH_MISMATCH');
  }

  if (input.decision === 'REJECT') {
    const canDeptReject =
      actor.role === 'DEPT_HEAD' &&
      actor.departmentId === req.departmentId &&
      req.status === 'PENDING_DEPT_HEAD';
    const canDirectorReject = actor.role === 'DIRECTOR' && req.status === 'PENDING_DIRECTOR';

    if (!canDeptReject && !canDirectorReject) {
      throw new Error(actor.role === 'DEPT_HEAD' || actor.role === 'DIRECTOR' ? 'INVALID_STATE' : 'FORBIDDEN');
    }

    const updated = await prisma.salaryAdjustmentRequest.update({
      where: { id },
      data: {
        status: 'REJECTED',
        rejectionReason: input.comment?.trim() || `${actor.title} không phê duyệt đề xuất này.`,
      },
    });

    await createDeduplicatedNotification({
      recipientRole: 'HR',
      type: 'SALARY_REJECTED',
      title: `Từ chối đề xuất nâng lương ${req.requestCode}`,
      message: `${actor.fullName} (${actor.title}) đã từ chối đề xuất cho ${req.employee.fullName}. Lý do: ${updated.rejectionReason}`,
      actionUrl: `/salary-requests?highlight=${req.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'SALARY_REQUEST_REJECTED',
      entityType: 'SalaryAdjustmentRequest',
      entityId: req.id,
      details: { requestCode: req.requestCode, comment: updated.rejectionReason },
    });

    return { salaryRequest: updated };
  }

  if (input.decision === 'DEPT_HEAD_APPROVE') {
    if (actor.role !== 'DEPT_HEAD' || actor.departmentId !== req.departmentId) {
      throw new Error('FORBIDDEN');
    }
    if (req.status !== 'PENDING_DEPT_HEAD') {
      throw new Error('INVALID_STATE');
    }
    if (!input.signatureImage) {
      throw new Error('SIGNATURE_REQUIRED');
    }

    const verificationCode = generateVerificationCode();
    const [signature, updated] = await prisma.$transaction([
      prisma.salaryAdjustmentSignature.create({
        data: {
          salaryRequestId: req.id,
          signerId: actor.id,
          signerRole: 'DEPT_HEAD',
          signerName: actor.fullName,
          signatureImage: input.signatureImage,
          documentHash: sha256Hash,
          verificationCode,
          comment: input.comment?.trim() || null,
          ipAddress: input.ipAddress,
          userAgent: input.userAgent,
        },
      }),
      prisma.salaryAdjustmentRequest.update({
        where: { id },
        data: { status: 'PENDING_DIRECTOR' },
      }),
    ]);

    await createDeduplicatedNotification({
      recipientRole: 'DIRECTOR',
      type: 'SALARY_PENDING_DIRECTOR',
      title: `Đề xuất nâng lương chờ Giám đốc ký duyệt: ${req.requestCode}`,
      message: `Trưởng phòng ${actor.fullName} đã ký duyệt đề xuất cho ${req.employee.fullName} (${formatCurrencyVnd(req.proposedBaseSalary)}). Vui lòng xem xét & ký số.`,
      actionUrl: `/salary-requests?highlight=${req.id}`,
      dedupeKey: `SALARY_DIRECTOR:${req.id}`,
    });

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'SALARY_REQUEST_DEPT_HEAD_SIGNED',
      entityType: 'SalaryAdjustmentRequest',
      entityId: req.id,
      details: { requestCode: req.requestCode, verificationCode, sha256Hash },
    });

    return { salaryRequest: updated, signature };
  }

  // DIRECTOR_APPROVE
  if (actor.role !== 'DIRECTOR') {
    throw new Error('FORBIDDEN');
  }
  if (req.status !== 'PENDING_DIRECTOR') {
    throw new Error('INVALID_STATE');
  }
  const hasDeptHeadSig = req.signatures.some((s) => s.signerRole === 'DEPT_HEAD');
  if (!hasDeptHeadSig) {
    throw new Error('DEPT_HEAD_SIGNATURE_REQUIRED');
  }
  if (!input.signatureImage) {
    throw new Error('SIGNATURE_REQUIRED');
  }

  const verificationCode = generateVerificationCode();
  const [signature, updated] = await prisma.$transaction([
    prisma.salaryAdjustmentSignature.create({
      data: {
        salaryRequestId: req.id,
        signerId: actor.id,
        signerRole: 'DIRECTOR',
        signerName: actor.fullName,
        signatureImage: input.signatureImage,
        documentHash: sha256Hash,
        verificationCode,
        comment: input.comment?.trim() || null,
        ipAddress: input.ipAddress,
        userAgent: input.userAgent,
      },
    }),
    prisma.salaryAdjustmentRequest.update({
      where: { id },
      data: { status: 'APPROVED' },
    }),
  ]);

  await createDeduplicatedNotification({
    recipientRole: 'HR',
    type: 'SALARY_APPROVED_FOR_CONTRACT',
    title: `Đã đủ 2 chữ ký duyệt lương: ${req.requestCode}`,
    message: `Trưởng phòng & Giám đốc đã ký duyệt nâng lương cho ${req.employee.fullName} (${formatCurrencyVnd(req.proposedBaseSalary)}). Bấm để tạo Hợp đồng / Phụ lục tự động điền mức lương này.`,
    actionUrl: `/contracts/new?salaryRequestId=${req.id}`,
    dedupeKey: `SALARY_APPROVED_HR:${req.id}`,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'SALARY_REQUEST_DIRECTOR_APPROVED',
    entityType: 'SalaryAdjustmentRequest',
    entityId: req.id,
    details: { requestCode: req.requestCode, verificationCode, sha256Hash },
  });

  return { salaryRequest: updated, signature };
}
