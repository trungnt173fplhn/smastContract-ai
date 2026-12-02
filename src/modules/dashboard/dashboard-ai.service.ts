import { prisma } from '@/core/db/prisma';
import { callGeminiJson } from '@/core/ai/gemini-client';
import type { SessionActor } from '@/core/security/rbac';
import { recordAuditLog } from '@/modules/audit/audit.service';
import {
  computeDaysUntilExpiry,
  formatCurrencyVnd,
  getContractTypeLabel,
  getMilestoneBucket,
} from '@/modules/contracts/contract.domain';
import {
  getSuggestedDashboardPromptsForRole,
  type RoleScopedDashboardAiResult,
} from './dashboard-ai.types';

export async function queryRoleScopedDashboardAi(actor: SessionActor, question: string) {
  const now = new Date();

  const contractWhere =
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
    where: contractWhere,
    select: {
      contractCode: true,
      version: true,
      title: true,
      contractType: true,
      status: true,
      departmentName: true,
      position: true,
      baseSalary: true,
      allowance: true,
      endDate: true,
    },
    orderBy: [{ updatedAt: 'desc' }],
    take: 150,
  });

  const active = contracts.filter((c) => c.status === 'ACTIVE' || c.status === 'EXPIRING_SOON');
  const pendingDirector = contracts.filter((c) => c.status === 'PENDING_DIRECTOR');
  const pendingEmployee = contracts.filter((c) => c.status === 'PENDING_EMPLOYEE');
  const expiring = active
    .map((c) => ({
      code: c.contractCode,
      position: c.position,
      dept: c.departmentName,
      days: computeDaysUntilExpiry(c.endDate, now),
    }))
    .filter((x) => {
      const bucket = getMilestoneBucket(x.days);
      return bucket !== null;
    });

  const totalActiveMonthlySalary = active.reduce((acc, c) => acc + c.baseSalary + c.allowance, 0);
  const pendingMonthlySalary = pendingDirector.reduce(
    (acc, c) => acc + c.baseSalary + c.allowance,
    0,
  );

  const policyAlerts =
    actor.role === 'HR' || actor.role === 'DIRECTOR'
      ? await prisma.policyUpdate.findMany({
          where: { impactLevel: { in: ['HIGH', 'MEDIUM'] }, reviewStatus: 'NEW' },
          select: { title: true, impactLevel: true },
          take: 5,
        })
      : [];

  const scopeLabel =
    actor.role === 'EMPLOYEE'
      ? 'Phạm vi Cá nhân (Bảo mật PII)'
      : actor.role === 'DEPT_HEAD'
        ? `Phạm vi Phòng ban: ${actor.departmentName ?? 'Bộ phận'}`
        : 'Phạm vi Toàn Công ty (HR / Ban Giám đốc)';

  const aggregatedStats = {
    role: actor.role,
    scope: scopeLabel,
    totalContractVersions: contracts.length,
    activeCount: active.length,
    activeTotalMonthlyCompVnd: totalActiveMonthlySalary,
    pendingDirectorCount: pendingDirector.length,
    pendingDirectorMonthlyCompVnd: pendingMonthlySalary,
    pendingEmployeeCount: pendingEmployee.length,
    expiringWithin45Days: expiring,
    highOrMediumPolicyAlerts: policyAlerts,
    contractSummaryRows:
      actor.role === 'EMPLOYEE'
        ? contracts.map((c) => ({
            code: c.contractCode,
            type: getContractTypeLabel(c.contractType),
            status: c.status,
            baseSalary: c.baseSalary,
            allowance: c.allowance,
            daysLeft: computeDaysUntilExpiry(c.endDate, now),
          }))
        : active.slice(0, 12).map((c) => ({
            code: c.contractCode,
            dept: c.departmentName,
            type: getContractTypeLabel(c.contractType),
            baseSalary: c.baseSalary,
          })),
  };

  let fallbackAnswer = '';
  const q = question.toLowerCase();
  if (actor.role === 'EMPLOYEE') {
    const latest = active[0] ?? contracts[0];
    if (!latest) {
      fallbackAnswer =
        'Hiện hồ sơ của bạn chưa có hợp đồng nào trên hệ thống. Bạn có thể hoàn tất tab Khai báo hồ sơ để tự động báo HR tạo hợp đồng.';
    } else {
      const days = computeDaysUntilExpiry(latest.endDate, now);
      const gross = latest.baseSalary + latest.allowance;
      const bhxh = latest.contractType === 'PROBATION' ? 0 : Math.round(latest.baseSalary * 0.105);
      fallbackAnswer = `Hợp đồng hiện tại của bạn là **${latest.contractCode}** (${getContractTypeLabel(latest.contractType)}, trạng thái ${latest.status}). Thu nhập thỏa thuận: **${formatCurrencyVnd(gross)}/tháng** (ước tính sau trích BHXH 10,5%: ~${formatCurrencyVnd(gross - bhxh)}). Thời hạn còn: **${days !== null ? `${days} ngày` : 'Không xác định thời hạn'}**.`;
    }
  } else if (q.includes('quỹ lương') || q.includes('ngân sách') || q.includes('lương')) {
    fallbackAnswer = `Trong **${scopeLabel}**: Tổng quỹ thu nhập/tháng của ${active.length} hợp đồng đang hiệu lực là **${formatCurrencyVnd(totalActiveMonthlySalary)}**. Hiện có ${pendingDirector.length} hợp đồng chờ Giám đốc ký với giá trị **${formatCurrencyVnd(pendingMonthlySalary)}/tháng**.`;
  } else if (q.includes('hết hạn') || q.includes('mốc') || q.includes('tái ký')) {
    fallbackAnswer =
      expiring.length > 0
        ? `Trong **${scopeLabel}**, có **${expiring.length} hợp đồng** đang nằm trong mốc nhắc 45/30/3 ngày: ${expiring
            .map((e) => `${e.code} (${e.position}, còn ${e.days} ngày)`)
            .join('; ')}.`
        : `Hiện không có hợp đồng nào trong ${scopeLabel} sắp hết hạn trong 45 ngày tới.`;
  } else {
    fallbackAnswer = `Tổng hợp **${scopeLabel}**: ${active.length} HĐ hiệu lực (quỹ lương ${formatCurrencyVnd(totalActiveMonthlySalary)}/tháng), ${expiring.length} HĐ sắp hết hạn (<=45 ngày), ${pendingDirector.length} HĐ chờ Giám đốc ký${policyAlerts.length > 0 ? `, và ${policyAlerts.length} cảnh báo Policy Radar chưa xử lý` : ''}.`;
  }

  const baseline: RoleScopedDashboardAiResult = {
    advisoryOnly: true,
    provider: 'rule-engine',
    scopeLabel,
    answer: fallbackAnswer,
    highlights: [
      `${active.length} hợp đồng đang hiệu lực`,
      `${expiring.length} hợp đồng trong mốc nhắc 3/30/45 ngày`,
      `Quỹ thu nhập hiệu lực: ${formatCurrencyVnd(totalActiveMonthlySalary)}/tháng`,
    ],
    suggestedPrompts: getSuggestedDashboardPromptsForRole(actor.role),
  };

  const prompt = [
    'Bạn là trợ lý phân tích dữ liệu HR & Hợp đồng cho nền tảng Smart Contract AI.',
    'Chỉ trả lời dựa trên số liệu tổng hợp RBAC dưới đây, tuyệt đối không bịa đặt số liệu ngoài phạm vi. Trả về JSON thuần:',
    '{"answer": string, "highlights": [string]}',
    `Vai trò & phạm vi: ${scopeLabel}`,
    `Số liệu thực tế: ${JSON.stringify(aggregatedStats)}`,
    `Câu hỏi người dùng: ${question}`,
  ].join('\n');

  const parsed = await callGeminiJson<{ answer?: string; highlights?: string[] }>(prompt, 12000, {
    feature: 'dashboard_ai_analyst',
    actorRole: actor.role,
  });

  await recordAuditLog({
    actorId: actor.id,
    actorName: actor.fullName,
    actorRole: actor.role,
    action: 'DASHBOARD_AI_ANALYST_QUERIED',
    entityType: 'Dashboard',
    entityId: actor.role,
    details: {
      provider: parsed?.answer ? 'gemini' : 'rule-engine',
      scopeLabel,
    },
  });

  if (parsed && typeof parsed.answer === 'string' && parsed.answer.trim()) {
    return {
      advisoryOnly: true,
      provider: 'gemini',
      scopeLabel,
      answer: parsed.answer.trim(),
      highlights:
        Array.isArray(parsed.highlights) && parsed.highlights.length > 0
          ? parsed.highlights.slice(0, 4)
          : baseline.highlights,
      suggestedPrompts: baseline.suggestedPrompts,
    };
  }

  return baseline;
}
