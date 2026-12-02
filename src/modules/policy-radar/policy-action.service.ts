import type { ContractType } from '@prisma/client';
import { prisma } from '@/core/db/prisma';
import { callGeminiJson } from '@/core/ai/gemini-client';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import { parseClausesJson, type ContractClause } from '@/modules/contracts/contract.domain';
import type { PolicyAiAnalysisResult } from './policy-radar.types';

export interface PolicyBlastContractItem {
  id: string;
  contractCode: string;
  version: number;
  title: string;
  contractType: ContractType;
  position: string;
  departmentName: string;
  baseSalary: number;
  status: string;
  matchReason: string;
}

export async function sweepPolicyImpactPortfolio(actor: SessionActor, policyUpdateId: string) {
  if (actor.role !== 'HR' && actor.role !== 'DIRECTOR') {
    throw new Error('FORBIDDEN');
  }

  const update = await prisma.policyUpdate.findUnique({ where: { id: policyUpdateId } });
  if (!update) throw new Error('NOT_FOUND');

  let aiMeta: Partial<PolicyAiAnalysisResult> = {};
  try {
    aiMeta = JSON.parse(update.aiAnalysisJson) as Partial<PolicyAiAnalysisResult>;
  } catch {
    aiMeta = {};
  }

  const affectedTypes: ContractType[] =
    Array.isArray(aiMeta.affectedContractTypes) && aiMeta.affectedContractTypes.length > 0
      ? aiMeta.affectedContractTypes
      : ['FIXED_TERM_12M', 'FIXED_TERM_24M', 'INDEFINITE'];

  const activeContracts = await prisma.contract.findMany({
    where: { status: { in: ['ACTIVE', 'EXPIRING_SOON', 'PENDING_DIRECTOR'] } },
    select: {
      id: true,
      contractCode: true,
      version: true,
      title: true,
      contractType: true,
      position: true,
      departmentName: true,
      baseSalary: true,
      status: true,
    },
    orderBy: [{ updatedAt: 'desc' }],
  });

  const impacted: PolicyBlastContractItem[] = activeContracts
    .filter((c) => affectedTypes.includes(c.contractType))
    .map((c) => ({
      ...c,
      matchReason: `Thuộc nhóm loại HĐ bị tác động (${c.contractType}) bởi chính sách "${update.title}"`,
    }));

  const templates = await prisma.contractTemplate.findMany({
    where: { isActive: true, contractType: { in: affectedTypes } },
    select: { id: true, code: true, name: true, contractType: true, version: true },
    orderBy: { code: 'asc' },
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'POLICY_BLAST_RADIUS_SWEPT',
    entityType: 'PolicyUpdate',
    entityId: update.id,
    details: {
      totalScanned: activeContracts.length,
      impactedCount: impacted.length,
      matchingTemplates: templates.length,
    },
  });

  return {
    policyId: update.id,
    policyTitle: update.title,
    impactLevel: update.impactLevel,
    totalScanned: activeContracts.length,
    impactedContracts: impacted,
    matchingTemplates: templates,
  };
}

export async function generateOrApplyTemplatePatchFromPolicy(
  actor: SessionActor,
  input: { policyUpdateId: string; templateId: string; apply?: boolean },
) {
  if (actor.role !== 'HR') {
    throw new Error('FORBIDDEN');
  }

  const [update, template] = await Promise.all([
    prisma.policyUpdate.findUnique({ where: { id: input.policyUpdateId } }),
    prisma.contractTemplate.findUnique({ where: { id: input.templateId } }),
  ]);

  if (!update || !template) throw new Error('NOT_FOUND');

  let aiMeta: Partial<PolicyAiAnalysisResult> = {};
  try {
    aiMeta = JSON.parse(update.aiAnalysisJson) as Partial<PolicyAiAnalysisResult>;
  } catch {
    aiMeta = {};
  }

  const clauses = parseClausesJson(template.clausesJson);
  const targetIndex = Math.max(
    0,
    clauses.findIndex(
      (c) =>
        c.title.toLowerCase().includes('lương') ||
        c.title.toLowerCase().includes('bảo hiểm') ||
        c.title.toLowerCase().includes('gia hạn'),
    ),
  );
  const targetClause = clauses[targetIndex] ?? {
    id: `tpl-pol-${Date.now()}`,
    title: 'Điều khoản Bổ sung Tuân thủ Pháp luật',
    content: '',
  };

  const baselineAfter = `${targetClause.content.replace(/\.$/, '')}. Cập nhật theo "${update.title}": ${aiMeta.recommendedClauseChanges ?? update.rawSummary}`;

  const prompt = [
    'Bạn là trợ lý pháp chế AI cập nhật Mẫu Hợp đồng Lao động khi có chính sách mới từ HR Policy Radar.',
    'Trả về JSON thuần:',
    '{"clauseTitle": string, "afterContent": string, "rationale": string}',
    `Chính sách mới: ${update.title} (${update.sourceUrl})`,
    `Khuyến nghị: ${aiMeta.recommendedClauseChanges ?? update.rawSummary}`,
    `Điều khoản mẫu hiện tại: ${JSON.stringify(targetClause)}`,
  ].join('\n');

  const parsed = await callGeminiJson<{
    clauseTitle?: string;
    afterContent?: string;
    rationale?: string;
  }>(prompt, 12000, { feature: 'policy_template_patch', actorRole: actor.role });

  const provider = parsed?.afterContent ? 'gemini' : 'rule-engine';
  const nextTitle = parsed?.clauseTitle || targetClause.title;
  const nextContent = parsed?.afterContent || baselineAfter;
  const rationale =
    parsed?.rationale ||
    `Cập nhật trực tiếp mẫu ${template.code} để đồng bộ quy định "${update.title}".`;

  if (input.apply) {
    const updatedClauses: ContractClause[] =
      targetIndex >= 0 && clauses[targetIndex]
        ? clauses.map((c, idx) =>
            idx === targetIndex ? { ...c, title: nextTitle, content: nextContent } : c,
          )
        : [...clauses, { id: targetClause.id, title: nextTitle, content: nextContent }];

    const [updatedTemplate] = await Promise.all([
      prisma.contractTemplate.update({
        where: { id: template.id },
        data: {
          clausesJson: JSON.stringify(updatedClauses),
          version: template.version + 1,
          updatedById: actor.id,
        },
      }),
      prisma.policyUpdate.update({
        where: { id: update.id },
        data: { reviewStatus: 'APPLIED_TO_TEMPLATE', acknowledgedById: actor.id },
      }),
    ]);

    await recordAuditLog({
      actorId: actor.id,
      actorName: actor.fullName,
      actorRole: actor.role,
      action: 'POLICY_PATCH_APPLIED_TO_TEMPLATE',
      entityType: 'ContractTemplate',
      entityId: updatedTemplate.id,
      details: {
        templateCode: updatedTemplate.code,
        newVersion: updatedTemplate.version,
        policyUpdateId: update.id,
      },
    });

    return {
      advisoryOnly: false as const,
      applied: true,
      provider,
      templateCode: updatedTemplate.code,
      newVersion: updatedTemplate.version,
      diff: {
        clauseTitle: nextTitle,
        beforeContent: targetClause.content,
        afterContent: nextContent,
        rationale,
      },
    };
  }

  return {
    advisoryOnly: true as const,
    applied: false,
    provider,
    templateCode: template.code,
    currentVersion: template.version,
    diff: {
      clauseTitle: nextTitle,
      beforeContent: targetClause.content,
      afterContent: nextContent,
      rationale,
    },
  };
}
