import { prisma } from '@/core/db/prisma';
import {
  canAccessEmployeeRecord,
  canCreateOrEditContract,
  type SessionActor,
} from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import type { PolicyAiAnalysisResult } from '@/modules/policy-radar/policy-radar.types';
import type { AiContractReviewResult } from './contract-ai.service';
import {
  askContractCopilot,
  extractContractDraftFromPdfScan,
  extractContractDraftFromText,
  generateDirectorExecutiveBrief,
  generateEmployeePlainDigest,
  suggestContractRedlinesWithAi,
  suggestDeptHeadEvaluationWithAi,
} from './contract-ai-copilot';
import { extractPlainTextFromUploadedDocument } from './contract-document-parser';
import { computeDaysUntilExpiry, diffContractTerms, parseClausesJson } from './contract.domain';

async function loadRecentPolicyNotices(onlyNew: boolean) {
  const rows = await prisma.policyUpdate.findMany({
    where: {
      impactLevel: { in: ['HIGH', 'MEDIUM'] },
      ...(onlyNew ? { reviewStatus: 'NEW' } : {}),
    },
    orderBy: [{ createdAt: 'desc' }],
    take: 3,
    select: {
      title: true,
      impactLevel: true,
      rawSummary: true,
      aiAnalysisJson: true,
    },
  });

  return rows.map((row) => {
    let parsed: Partial<PolicyAiAnalysisResult> = {};
    try {
      parsed = JSON.parse(row.aiAnalysisJson) as Partial<PolicyAiAnalysisResult>;
    } catch {
      parsed = {};
    }
    return {
      title: row.title,
      impactLevel: row.impactLevel,
      summary: parsed.summary ?? row.rawSummary,
      recommendedClauseChanges: parsed.recommendedClauseChanges ?? row.rawSummary,
    };
  });
}

export async function getContractRedlineSuggestions(
  actor: SessionActor,
  contractId: string,
  instruction?: string,
) {
  if (!canCreateOrEditContract(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: { employee: true },
  });
  if (!contract) throw new Error('NOT_FOUND');

  const policyNotices = await loadRecentPolicyNotices(true);

  const result = await suggestContractRedlinesWithAi({
    title: contract.title,
    contractType: contract.contractType,
    position: contract.position,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    startDate: contract.startDate,
    endDate: contract.endDate,
    clausesJson: contract.clausesJson,
    instruction,
    policyNotices,
    actorRole: actor.role,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_AI_REDLINE_SUGGESTED',
    entityType: 'Contract',
    entityId: contract.id,
    details: {
      contractCode: contract.contractCode,
      provider: result.provider,
      suggestionCount: result.suggestions.length,
    },
  });

  return result;
}

export async function queryContractCopilot(
  actor: SessionActor,
  contractId: string,
  question: string,
  history?: Array<{ role: 'user' | 'assistant'; content: string }>,
) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      employee: true,
      parentContract: true,
    },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) {
    throw new Error('FORBIDDEN');
  }

  const policyNotices = await loadRecentPolicyNotices(false);

  const clauses = parseClausesJson(contract.clausesJson);
  const parentDiffs = contract.parentContract
    ? diffContractTerms(contract.parentContract, contract)
    : [];

  const result = await askContractCopilot({
    contractCode: contract.contractCode,
    version: contract.version,
    title: contract.title,
    contractType: contract.contractType,
    status: contract.status,
    position: contract.position,
    departmentName: contract.departmentName,
    workLocation: contract.workLocation,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    workingHours: contract.workingHours,
    startDate: contract.startDate,
    endDate: contract.endDate,
    clauses,
    parentDiffs,
    actorRole: actor.role,
    question,
    history,
    policyNotices,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_AI_COPILOT_QUERIED',
    entityType: 'Contract',
    entityId: contract.id,
    details: { contractCode: contract.contractCode, provider: result.provider },
  });

  return result;
}

export async function getContractExecutiveBrief(actor: SessionActor, contractId: string) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: {
      employee: true,
      parentContract: true,
      renewalReview: true,
    },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) {
    throw new Error('FORBIDDEN');
  }

  const policyNotices = await loadRecentPolicyNotices(true);

  const parentDiffs = contract.parentContract
    ? diffContractTerms(contract.parentContract, contract)
    : [];

  let parsedAiReview: AiContractReviewResult | null = null;
  if (contract.aiReviewJson) {
    try {
      parsedAiReview = JSON.parse(contract.aiReviewJson) as AiContractReviewResult;
    } catch {
      parsedAiReview = null;
    }
  }

  return generateDirectorExecutiveBrief({
    contractCode: contract.contractCode,
    version: contract.version,
    title: contract.title,
    contractType: contract.contractType,
    status: contract.status,
    employeeName: contract.employee.fullName,
    position: contract.position,
    departmentName: contract.departmentName,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    parentBaseSalary: contract.parentContract?.baseSalary ?? null,
    parentDiffs,
    renewalReview: contract.renewalReview
      ? {
          deptHeadDecision: contract.renewalReview.deptHeadDecision,
          deptHeadNote: contract.renewalReview.deptHeadNote,
          employeeResponse: contract.renewalReview.employeeResponse,
        }
      : null,
    aiReview: parsedAiReview,
    policyNotices,
    actorRole: actor.role,
  });
}

export async function parseUploadedContractDraft(
  actor: SessionActor,
  input: { fileName?: string; buffer?: Buffer; rawText?: string },
) {
  if (!canCreateOrEditContract(actor.role)) {
    throw new Error('FORBIDDEN');
  }

  const extractedText =
    input.rawText?.trim() ||
    (input.buffer && input.fileName
      ? extractPlainTextFromUploadedDocument(input.fileName, input.buffer)
      : '');

  const isPdfScanFallback =
    !input.rawText?.trim() &&
    Boolean(input.buffer) &&
    Boolean(input.fileName?.toLowerCase().endsWith('.pdf')) &&
    extractedText.length < 80;

  if (!isPdfScanFallback && (!extractedText || extractedText.length < 20)) {
    throw new Error('EMPTY_DOCUMENT_TEXT');
  }

  const result = isPdfScanFallback
    ? await extractContractDraftFromPdfScan(input.buffer!, actor.role)
    : await extractContractDraftFromText(extractedText, actor.role);

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'CONTRACT_AI_DOCUMENT_IMPORTED',
    entityType: 'Contract',
    entityId: input.fileName ?? 'raw-text',
    details: {
      provider: result.provider,
      visionPdfFallback: isPdfScanFallback,
      detectedType: result.extracted.contractType,
      clauseCount: result.extracted.clauses.length,
    },
  });

  return result;
}

export async function getDeptHeadRenewalAssist(actor: SessionActor, contractId: string) {
  if (actor.role !== 'DEPT_HEAD') {
    throw new Error('FORBIDDEN');
  }

  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: { employee: true },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!actor.departmentId || contract.employee.departmentId !== actor.departmentId) {
    throw new Error('FORBIDDEN');
  }

  const priorFixedCount = await prisma.contract.count({
    where: {
      employeeId: contract.employeeId,
      contractType: { in: ['FIXED_TERM_12M', 'FIXED_TERM_24M'] },
      status: { notIn: ['DRAFT', 'REJECTED'] },
    },
  });

  return suggestDeptHeadEvaluationWithAi({
    contractCode: contract.contractCode,
    contractType: contract.contractType,
    position: contract.position,
    departmentName: contract.departmentName,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    daysUntilExpiry: computeDaysUntilExpiry(contract.endDate),
    priorFixedCount,
    actorRole: actor.role,
  });
}

export async function getEmployeePlainDigest(actor: SessionActor, contractId: string) {
  const contract = await prisma.contract.findUnique({
    where: { id: contractId },
    include: { employee: true },
  });
  if (!contract) throw new Error('NOT_FOUND');
  if (!canAccessEmployeeRecord(actor, contract.employee)) {
    throw new Error('FORBIDDEN');
  }

  return generateEmployeePlainDigest({
    contractCode: contract.contractCode,
    title: contract.title,
    contractType: contract.contractType,
    position: contract.position,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    startDate: contract.startDate,
    endDate: contract.endDate,
    clauses: parseClausesJson(contract.clausesJson),
    actorRole: actor.role,
  });
}
