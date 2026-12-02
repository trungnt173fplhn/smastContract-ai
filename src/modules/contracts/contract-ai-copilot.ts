import type { ContractType, ContractStatus, Role } from '@prisma/client';
import { callGeminiJson, callGeminiMultimodalJson } from '@/core/ai/gemini-client';
import type { AiContractReviewResult } from './contract-ai.service';
import {
  formatCurrencyVnd,
  getContractTypeLabel,
  getDefaultClauses,
  parseClausesJson,
  type ContractClause,
  type ContractDiffItem,
} from './contract.domain';

export interface AiRedlineSuggestion {
  id: string;
  targetClauseId: string | null;
  action: 'ADD' | 'MODIFY';
  clauseTitle: string;
  beforeContent: string | null;
  afterContent: string;
  rationale: string;
  legalBasis: string;
}

export interface AiRedlineResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  summary: string;
  suggestions: AiRedlineSuggestion[];
  generatedAt: string;
}

export interface AiCopilotAnswer {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  answer: string;
  citations: string[];
  suggestedFollowUps: string[];
  answeredAt: string;
}

export interface DirectorExecutiveBrief {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  headline: string;
  decisionSignal: 'RECOMMEND_APPROVE' | 'REVIEW_CAREFULLY' | 'HIGH_RISK';
  keyMetrics: Array<{ label: string; value: string; tone: 'neutral' | 'good' | 'warn' }>;
  highlights: string[];
  complianceChecks: string[];
  generatedAt: string;
}

export interface ExtractedContractDraftResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  confidence: 'high' | 'medium';
  extracted: {
    title: string;
    contractType: ContractType;
    position: string;
    workLocation: string;
    baseSalary: number;
    allowance: number;
    workingHours: string;
    startDate: string;
    endDate: string | null;
    clauses: ContractClause[];
    notes: string;
  };
  riskNotes: string[];
}

function buildRuleBasedRedlines(input: {
  contractType: ContractType;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clauses: ContractClause[];
  instruction?: string;
  policyNotices?: Array<{ title: string; recommendedClauseChanges: string }>;
}): AiRedlineResult {
  const suggestions: AiRedlineSuggestion[] = [];
  const joined = input.clauses.map((c) => `${c.title} ${c.content}`.toLowerCase()).join(' ');

  if (!joined.includes('bảo mật') && !joined.includes('nda')) {
    suggestions.push({
      id: 'redline-add-nda',
      targetClauseId: null,
      action: 'ADD',
      clauseTitle: 'Điều bổ sung. Bảo mật thông tin & Sở hữu trí tuệ (NDA)',
      beforeContent: null,
      afterContent:
        'Người lao động cam kết bảo mật tuyệt đối dữ liệu khách hàng, mã nguồn, thông tin lương thưởng và tài sản trí tuệ của Công ty trong suốt thời hạn hợp đồng và tối thiểu 24 tháng sau khi chấm dứt hợp đồng.',
      rationale: 'Hợp đồng hiện chưa có điều khoản NDA bảo vệ tài sản trí tuệ và PII nội bộ.',
      legalBasis: 'Điều 21 Bộ luật Lao động 2019 & Luật Sở hữu trí tuệ',
    });
  }

  const salaryClause = input.clauses.find(
    (c) => c.title.toLowerCase().includes('lương') || c.content.toLowerCase().includes('lương'),
  );
  if (
    (!joined.includes('bhxh') && input.contractType !== 'PROBATION') ||
    (input.policyNotices && input.policyNotices.length > 0 && salaryClause)
  ) {
    const policySuffix = input.policyNotices?.[0]
      ? ` Căn cứ rà soát mới (${input.policyNotices[0].title}), mức lương cơ bản đảm bảo không thấp hơn mức lương tối thiểu vùng hiện hành.`
      : '';
    if (salaryClause) {
      suggestions.push({
        id: 'redline-mod-salary-bhxh',
        targetClauseId: salaryClause.id,
        action: 'MODIFY',
        clauseTitle: salaryClause.title,
        beforeContent: salaryClause.content,
        afterContent: `${salaryClause.content.replace(/\.$/, '')}. Hai bên thực hiện trích đóng BHXH, BHYT, BHTN đầy đủ theo mức tiền lương làm căn cứ đóng quy định tại Luật BHXH hiện hành.${policySuffix}`,
        rationale:
          input.policyNotices?.[0]?.recommendedClauseChanges ??
          'Chuẩn hóa nghĩa vụ trích đóng BHXH/BHYT/BHTN và đối chiếu sàn lương tối thiểu vùng.',
        legalBasis: 'Điều 90 BLLĐ 2019 & Luật BHXH 2024',
      });
    } else {
      suggestions.push({
        id: 'redline-add-bhxh',
        targetClauseId: null,
        action: 'ADD',
        clauseTitle: 'Điều bổ sung. Lương, Phụ cấp & Nghĩa vụ BHXH',
        beforeContent: null,
        afterContent: `Mức lương cơ bản ${formatCurrencyVnd(input.baseSalary)} và phụ cấp ${formatCurrencyVnd(input.allowance)}/tháng. Người lao động được tham gia BHXH, BHYT, BHTN theo tỷ lệ luật định.${policySuffix}`,
        rationale: 'Bổ sung điều khoản căn cứ đóng BHXH bắt buộc.',
        legalBasis: 'Điều 168 BLLĐ 2019 & Luật BHXH 2024',
      });
    }
  }

  if (input.contractType === 'PROBATION') {
    const probClause = input.clauses.find((c) => c.title.toLowerCase().includes('thử việc'));
    if (!joined.includes('85%') || !joined.includes('báo trước')) {
      suggestions.push({
        id: 'redline-probation-guard',
        targetClauseId: probClause?.id ?? null,
        action: probClause ? 'MODIFY' : 'ADD',
        clauseTitle: probClause?.title ?? 'Điều bổ sung. Quyền lợi & Hủy bỏ Thử việc',
        beforeContent: probClause?.content ?? null,
        afterContent:
          'Tiền lương thử việc tối thiểu bằng 85% mức lương chính thức của công việc. Thời gian thử việc không quá 60 ngày đối với công việc cần trình độ cao đẳng trở lên; mỗi bên có quyền hủy bỏ hợp đồng thử việc mà không cần báo trước và không phải bồi thường.',
        rationale: 'Đảm bảo chặt chẽ tỷ lệ lương 85% và quyền hủy bỏ trong thời gian thử việc.',
        legalBasis: 'Điều 25, 26, 27 Bộ luật Lao động 2019',
      });
    }
  }

  if (input.contractType === 'SALARY_INCREASE') {
    const incClause = input.clauses[1] ?? input.clauses[0];
    if (incClause && !joined.includes('d02')) {
      suggestions.push({
        id: 'redline-salary-inc-bhxh',
        targetClauseId: incClause.id,
        action: 'MODIFY',
        clauseTitle: incClause.title,
        beforeContent: incClause.content,
        afterContent: `${incClause.content.replace(/\.$/, '')}. Bộ phận Nhân sự cập nhật mức lương đóng BHXH mới (${formatCurrencyVnd(input.baseSalary)}) kể từ ngày phụ lục có hiệu lực và giữ nguyên các điều khoản khác của Hợp đồng lao động gốc.`,
        rationale: 'Nêu rõ hiệu lực điều chỉnh căn cứ BHXH và tính kế thừa hợp đồng gốc.',
        legalBasis: 'Điều 22, 33 Bộ luật Lao động 2019',
      });
    }
  }

  if (input.instruction?.trim() && suggestions.length === 0) {
    const firstClause = input.clauses[0];
    suggestions.push({
      id: 'redline-custom-instruction',
      targetClauseId: null,
      action: 'ADD',
      clauseTitle: 'Điều bổ sung. Thỏa thuận theo yêu cầu HR',
      beforeContent: firstClause ? null : null,
      afterContent: `Hai bên thống nhất bổ sung quy định cụ thể về "${input.instruction.trim()}" phù hợp với nội quy lao động hiện hành của Công ty và Bộ luật Lao động 2019.`,
      rationale: `Khởi tạo điều khoản mới bám sát yêu cầu chỉnh sửa: "${input.instruction.trim()}".`,
      legalBasis: 'Bộ luật Lao động 2019',
    });
  }

  if (suggestions.length === 0) {
    const last = input.clauses[input.clauses.length - 1];
    if (last) {
      suggestions.push({
        id: 'redline-polish-renewal',
        targetClauseId: last.id,
        action: 'MODIFY',
        clauseTitle: last.title,
        beforeContent: last.content,
        afterContent: `${last.content.replace(/\.$/, '')}. Hai bên ưu tiên thông báo kế hoạch gia hạn tại các mốc 45 ngày, 30 ngày và 3 ngày trước khi hết hạn qua hệ thống Smart Contract AI có xác thực SHA-256.`,
        rationale: 'Chuẩn hóa quy trình nhắc gia hạn 45/30/3 ngày và lưu vết ký số điện tử.',
        legalBasis: 'Luật Giao dịch điện tử 2023 & Điều 20 BLLĐ 2019',
      });
    }
  }

  return {
    advisoryOnly: true,
    provider: 'rule-engine',
    summary: `AI đề xuất ${suggestions.length} chỉnh sửa điều khoản cụ thể (chỉ áp dụng khi HR xác nhận).`,
    suggestions,
    generatedAt: new Date().toISOString(),
  };
}

export async function suggestContractRedlinesWithAi(input: {
  title: string;
  contractType: ContractType;
  position: string;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clausesJson: string;
  instruction?: string;
  policyNotices?: Array<{ title: string; recommendedClauseChanges: string }>;
  actorRole?: Role;
}): Promise<AiRedlineResult> {
  const clauses = parseClausesJson(input.clausesJson);
  const baseline = buildRuleBasedRedlines({
    contractType: input.contractType,
    baseSalary: input.baseSalary,
    allowance: input.allowance,
    startDate: input.startDate,
    endDate: input.endDate,
    clauses,
    instruction: input.instruction,
    policyNotices: input.policyNotices,
  });

  const prompt = [
    'Bạn là trợ lý pháp chế AI chuyên Bộ luật Lao động Việt Nam 2019 & Luật BHXH 2024.',
    'Hãy đề xuất tối đa 3 chỉnh sửa cụ thể (Smart Redline) giúp hợp đồng chặt chẽ hơn. Trả về JSON thuần:',
    '{"summary": string, "suggestions": [{"id": string, "targetClauseId": string | null, "action": "ADD" | "MODIFY", "clauseTitle": string, "beforeContent": string | null, "afterContent": string, "rationale": string, "legalBasis": string}]}',
    'Nếu action="MODIFY" thì targetClauseId phải khớp id điều khoản hiện có và beforeContent là nội dung cũ.',
    `Hợp đồng: ${input.title} (${getContractTypeLabel(input.contractType)}) — Chức danh: ${input.position}`,
    `Lương cơ bản: ${input.baseSalary} VND, Phụ cấp: ${input.allowance} VND`,
    `Điều khoản hiện có: ${JSON.stringify(clauses)}`,
    input.instruction ? `Yêu cầu bổ sung của HR: ${input.instruction}` : '',
    input.policyNotices?.length
      ? `Cảnh báo chính sách mới (Policy Radar): ${JSON.stringify(input.policyNotices)}`
      : '',
  ].join('\n');

  const parsed = await callGeminiJson<{
    summary?: string;
    suggestions?: Array<Partial<AiRedlineSuggestion>>;
  }>(prompt, 12000, { feature: 'contract_redline', actorRole: input.actorRole });

  if (parsed && Array.isArray(parsed.suggestions) && parsed.suggestions.length > 0) {
    const normalized: AiRedlineSuggestion[] = parsed.suggestions
      .filter((s) => typeof s.clauseTitle === 'string' && typeof s.afterContent === 'string')
      .slice(0, 3)
      .map((s, idx) => ({
        id: s.id ?? `gemini-redline-${idx + 1}`,
        targetClauseId: s.targetClauseId ?? null,
        action: s.action === 'MODIFY' && s.targetClauseId ? 'MODIFY' : 'ADD',
        clauseTitle: s.clauseTitle!,
        beforeContent: s.beforeContent ?? null,
        afterContent: s.afterContent!,
        rationale: s.rationale ?? 'Tối ưu chặt chẽ pháp lý lao động.',
        legalBasis: s.legalBasis ?? 'Bộ luật Lao động 2019',
      }));

    if (normalized.length > 0) {
      return {
        advisoryOnly: true,
        provider: 'gemini',
        summary: parsed.summary ?? `Gemini đề xuất ${normalized.length} chỉnh sửa điều khoản.`,
        suggestions: normalized,
        generatedAt: new Date().toISOString(),
      };
    }
  }

  return baseline;
}

function buildRuleBasedCopilotAnswer(input: {
  contractCode: string;
  version: number;
  contractType: ContractType;
  status: ContractStatus;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clauses: ContractClause[];
  parentDiffs: ContractDiffItem[];
  question: string;
  policyNotices: Array<{ title: string; summary: string }>;
}): AiCopilotAnswer {
  const q = input.question.toLowerCase();
  const totalComp = input.baseSalary + input.allowance;
  const citations: string[] = [];
  let answer = '';

  if (q.includes('báo trước') || q.includes('nghỉ việc') || q.includes('chấm dứt')) {
    if (input.contractType === 'PROBATION') {
      answer = `Đây là **Hợp đồng Thử việc (${input.contractCode})**. Theo Điều 27 Bộ luật Lao động 2019, trong thời gian thử việc mỗi bên có quyền hủy bỏ hợp đồng thử việc mà **không cần báo trước** và không phải bồi thường nếu công việc không đạt yêu cầu.`;
      citations.push('Điều 27 Bộ luật Lao động 2019');
    } else if (input.contractType === 'INDEFINITE') {
      answer = `Hợp đồng **${input.contractCode}** là hợp đồng không xác định thời hạn. Người lao động đơn phương chấm dứt cần báo trước **ít nhất 45 ngày** (Điều 35 BLLĐ 2019).`;
      citations.push('Điều 35 Bộ luật Lao động 2019');
    } else {
      answer = `Hợp đồng **${input.contractCode}** thuộc loại xác định thời hạn. Người lao động đơn phương chấm dứt cần báo trước **ít nhất 30 ngày**; phía Công ty nhắc tái ký tự động tại các mốc 45 / 30 / 3 ngày trước ngày hết hạn (${input.endDate ? input.endDate.toISOString().slice(0, 10) : 'chưa đặt'}).`;
      citations.push('Điều 35, Điều 45 Bộ luật Lao động 2019');
    }
  } else if (q.includes('lương') || q.includes('bhxh') || q.includes('phụ cấp') || q.includes('thu nhập')) {
    const bhxhWorkerEst = Math.round(input.baseSalary * 0.105);
    answer = `Trên bản **v${input.version}** của ${input.contractCode}: Lương cơ bản là **${formatCurrencyVnd(input.baseSalary)}**, Phụ cấp **${formatCurrencyVnd(input.allowance)}** (Tổng thu nhập gộp: **${formatCurrencyVnd(totalComp)}/tháng**). Phần trích đóng BHXH/BHYT/BHTN phía NLĐ (tạm tính 10,5% trên lương CB) khoảng **${formatCurrencyVnd(bhxhWorkerEst)}/tháng**.`;
    if (input.parentDiffs.length > 0) {
      answer += ` So với bản trước, có ${input.parentDiffs.length} thay đổi đã được ghi nhận.`;
    }
    citations.push('Điều 90 BLLĐ 2019', 'Luật BHXH 2024');
  } else if (q.includes('chính sách') || q.includes('radar') || q.includes('luật mới')) {
    if (input.policyNotices.length > 0) {
      answer = `Hiện có **${input.policyNotices.length} cảnh báo chính sách** đang theo dõi trên HR Policy Radar, nổi bật: "${input.policyNotices[0].title}" — ${input.policyNotices[0].summary}. HR nên đối chiếu Điều khoản lương/BHXH trước khi chốt tái ký.`;
      citations.push('HR Policy Radar nội bộ');
    } else {
      answer = 'Hiện chưa có cảnh báo Policy Radar mức cao nào chưa xử lý ảnh hưởng trực tiếp tới hợp đồng này.';
    }
  } else {
    answer = `Hợp đồng **${input.contractCode} (v${input.version})** thuộc loại **${getContractTypeLabel(input.contractType)}**, trạng thái **${input.status}**, gồm ${input.clauses.length} điều khoản chuẩn. Lương CB **${formatCurrencyVnd(input.baseSalary)}** + Phụ cấp **${formatCurrencyVnd(input.allowance)}**. Mọi thông tin AI chỉ mang tính tham vấn; hành động ký số vẫn cần xác nhận trực tiếp từ Giám đốc/NLĐ.`;
    citations.push(...input.clauses.slice(0, 2).map((c) => c.title));
  }

  return {
    advisoryOnly: true,
    provider: 'rule-engine',
    answer,
    citations,
    suggestedFollowUps: [
      'Nghỉ việc trước hạn cần báo trước bao nhiêu ngày?',
      'Tổng thu nhập và căn cứ đóng BHXH hiện tại?',
      'Có chính sách lao động mới nào cần đối chiếu không?',
    ],
    answeredAt: new Date().toISOString(),
  };
}

export async function askContractCopilot(input: {
  contractCode: string;
  version: number;
  title: string;
  contractType: ContractType;
  status: ContractStatus;
  position: string;
  departmentName: string;
  workLocation: string;
  baseSalary: number;
  allowance: number;
  workingHours: string;
  startDate: Date;
  endDate: Date | null;
  clauses: ContractClause[];
  parentDiffs: ContractDiffItem[];
  actorRole: string;
  question: string;
  history?: Array<{ role: 'user' | 'assistant'; content: string }>;
  policyNotices: Array<{ title: string; summary: string }>;
}): Promise<AiCopilotAnswer> {
  const baseline = buildRuleBasedCopilotAnswer(input);

  const prompt = [
    'Bạn là Smart Contract Copilot — trợ lý pháp chế & nhân sự trả lời dựa trên CHÍNH XÁC hợp đồng dưới đây và Bộ luật Lao động Việt Nam 2019.',
    'Không bịa số liệu, không tự động ký/duyệt, luôn giữ vai trò tham vấn (Advisory). Trả lời tiếng Việt ngắn gọn, rõ ràng dạng JSON thuần:',
    '{"answer": string, "citations": [string], "suggestedFollowUps": [string]}',
    `Vai trò người hỏi: ${input.actorRole}`,
    `Hợp đồng: ${input.contractCode} v${input.version} | ${input.title} | Loại: ${getContractTypeLabel(input.contractType)} | Trạng thái: ${input.status}`,
    `Chức danh: ${input.position} | Phòng ban: ${input.departmentName} | Nơi làm việc: ${input.workLocation}`,
    `Lương CB: ${input.baseSalary} VND | Phụ cấp: ${input.allowance} VND | Giờ làm: ${input.workingHours}`,
    `Thời hạn: ${input.startDate.toISOString().slice(0, 10)} -> ${input.endDate ? input.endDate.toISOString().slice(0, 10) : 'Không thời hạn'}`,
    `Điều khoản: ${JSON.stringify(input.clauses)}`,
    input.parentDiffs.length ? `Thay đổi so với bản cũ: ${JSON.stringify(input.parentDiffs)}` : '',
    input.policyNotices.length ? `Chính sách Policy Radar mới: ${JSON.stringify(input.policyNotices)}` : '',
    input.history?.length ? `Lịch sử chat gần đây: ${JSON.stringify(input.history.slice(-4))}` : '',
    `Câu hỏi hiện tại: ${input.question}`,
  ].join('\n');

  const parsed = await callGeminiJson<Partial<AiCopilotAnswer>>(prompt, 12000, {
    feature: 'contract_copilot',
    actorRole: input.actorRole as Role,
  });
  if (parsed && typeof parsed.answer === 'string' && parsed.answer.trim()) {
    return {
      advisoryOnly: true,
      provider: 'gemini',
      answer: parsed.answer.trim(),
      citations: Array.isArray(parsed.citations) ? parsed.citations : baseline.citations,
      suggestedFollowUps: Array.isArray(parsed.suggestedFollowUps) && parsed.suggestedFollowUps.length > 0
        ? parsed.suggestedFollowUps.slice(0, 3)
        : baseline.suggestedFollowUps,
      answeredAt: new Date().toISOString(),
    };
  }

  return baseline;
}

export async function generateDirectorExecutiveBrief(input: {
  contractCode: string;
  version: number;
  title: string;
  contractType: ContractType;
  status: ContractStatus;
  employeeName: string;
  position: string;
  departmentName: string;
  baseSalary: number;
  allowance: number;
  parentBaseSalary?: number | null;
  parentDiffs: ContractDiffItem[];
  renewalReview?: {
    deptHeadDecision?: string | null;
    deptHeadNote?: string | null;
    employeeResponse?: string | null;
  } | null;
  aiReview: AiContractReviewResult | null;
  policyNotices: Array<{ title: string; impactLevel: string }>;
  actorRole?: Role;
}): Promise<DirectorExecutiveBrief> {
  const totalComp = input.baseSalary + input.allowance;
  const deltaSalary =
    typeof input.parentBaseSalary === 'number' && input.parentBaseSalary > 0
      ? Math.round(((input.baseSalary - input.parentBaseSalary) / input.parentBaseSalary) * 1000) / 10
      : null;

  const score = input.aiReview?.overallScore ?? 85;
  const hasHighRisk =
    input.aiReview?.overallRisk === 'high' ||
    input.parentDiffs.some((d) => d.impact === 'warning') ||
    input.renewalReview?.deptHeadDecision === 'RECOMMEND_TERMINATION';

  const decisionSignal: DirectorExecutiveBrief['decisionSignal'] = hasHighRisk
    ? 'HIGH_RISK'
    : score < 80 || input.policyNotices.some((p) => p.impactLevel === 'HIGH')
      ? 'REVIEW_CAREFULLY'
      : 'RECOMMEND_APPROVE';

  const keyMetrics: DirectorExecutiveBrief['keyMetrics'] = [
    {
      label: 'Lương CB đề xuất',
      value:
        deltaSalary !== null
          ? `${formatCurrencyVnd(input.baseSalary)} (${deltaSalary >= 0 ? '+' : ''}${deltaSalary}%)`
          : formatCurrencyVnd(input.baseSalary),
      tone: deltaSalary !== null && deltaSalary < 0 ? 'warn' : 'good',
    },
    {
      label: 'Tổng thu nhập/tháng',
      value: formatCurrencyVnd(totalComp),
      tone: 'neutral',
    },
    {
      label: 'Điểm tuân thủ AI',
      value: `${score}/100`,
      tone: score >= 85 ? 'good' : 'warn',
    },
    {
      label: 'Đồng thuận tái ký',
      value:
        input.renewalReview?.deptHeadDecision === 'APPROVE_RENEWAL' &&
        input.renewalReview?.employeeResponse === 'AGREE_RENEWAL'
          ? 'Trưởng BP & NV đồng thuận'
          : input.renewalReview?.deptHeadDecision === 'RECOMMEND_TERMINATION'
            ? 'Trưởng BP đề xuất dừng'
            : input.contractType === 'SALARY_INCREASE'
              ? 'Điều chỉnh thu nhập'
              : 'Hồ sơ mới / Đang trình',
      tone:
        input.renewalReview?.deptHeadDecision === 'RECOMMEND_TERMINATION' ? 'warn' : 'good',
    },
  ];

  const baselineHighlights: string[] = [];
  if (input.parentDiffs.length > 0) {
    baselineHighlights.push(
      `Phiên bản v${input.version} có ${input.parentDiffs.length} thay đổi so với bản trước: ${input.parentDiffs
        .map((d) => `${d.label} (${d.oldValue} → ${d.newValue})`)
        .join('; ')}.`,
    );
  } else {
    baselineHighlights.push(
      `${getContractTypeLabel(input.contractType)} cho ${input.employeeName} — ${input.position} (${input.departmentName}).`,
    );
  }
  if (input.aiReview?.summary) {
    baselineHighlights.push(input.aiReview.summary);
  }
  if (input.policyNotices.length > 0) {
    baselineHighlights.push(
      `Policy Radar ghi nhận ${input.policyNotices.length} chính sách cần lưu ý (${input.policyNotices[0].title}).`,
    );
  }

  const baseline: DirectorExecutiveBrief = {
    advisoryOnly: true,
    provider: 'rule-engine',
    headline:
      decisionSignal === 'HIGH_RISK'
        ? 'Cần Giám đốc rà soát kỹ trước khi ký số (có cảnh báo trọng yếu)'
        : decisionSignal === 'REVIEW_CAREFULLY'
          ? 'Đạt chuẩn cơ bản — nên đối chiếu thêm 1-2 lưu ý chính sách trước khi ký'
          : 'Hồ sơ đầy đủ điều kiện & tuân thủ cao — sẵn sàng để Giám đốc phê duyệt ký số',
    decisionSignal,
    keyMetrics,
    highlights: baselineHighlights,
    complianceChecks: [
      `Đã đối chiếu cấu trúc ${getContractTypeLabel(input.contractType)}`,
      `Trạng thái hiện tại: ${input.status} · Phiên bản v${input.version}`,
      'Snapshot SHA-256 sẽ khóa bất biến ngay khi Giám đốc ký',
    ],
    generatedAt: new Date().toISOString(),
  };

  const prompt = [
    'Bạn là trợ lý điều hành cho Giám đốc trước khi ký số hợp đồng lao động.',
    'Hãy viết bản Executive Brief 15 giây thật súc tích từ dữ liệu dưới đây dưới dạng JSON thuần:',
    '{"headline": string, "highlights": [string], "complianceChecks": [string]}',
    `Hợp đồng: ${input.contractCode} v${input.version} (${getContractTypeLabel(input.contractType)})`,
    `Nhân sự: ${input.employeeName} - ${input.position} (${input.departmentName})`,
    `Thu nhập: Lương CB ${input.baseSalary} VND, Phụ cấp ${input.allowance} VND (Lương trước đó: ${input.parentBaseSalary ?? 'Không có'})`,
    `Điểm AI: ${score}/100 (${input.aiReview?.summary ?? ''})`,
    `Diff: ${JSON.stringify(input.parentDiffs)} | Tái ký: ${JSON.stringify(input.renewalReview ?? null)}`,
    `Policy Radar: ${JSON.stringify(input.policyNotices)}`,
  ].join('\n');

  const parsed = await callGeminiJson<{
    headline?: string;
    highlights?: string[];
    complianceChecks?: string[];
  }>(prompt, 12000, { feature: 'executive_brief', actorRole: input.actorRole });

  if (parsed && typeof parsed.headline === 'string' && Array.isArray(parsed.highlights)) {
    return {
      ...baseline,
      provider: 'gemini',
      headline: parsed.headline,
      highlights: parsed.highlights.slice(0, 4),
      complianceChecks: Array.isArray(parsed.complianceChecks)
        ? parsed.complianceChecks.slice(0, 4)
        : baseline.complianceChecks,
    };
  }

  return baseline;
}

function parseRuleBasedContractText(rawText: string): ExtractedContractDraftResult {
  const clean = rawText.trim();
  const lower = clean.toLowerCase();

  let contractType: ContractType = 'FIXED_TERM_12M';
  if (lower.includes('tăng lương') || lower.includes('điều chỉnh lương')) {
    contractType = 'SALARY_INCREASE';
  } else if (lower.includes('thử việc')) {
    contractType = 'PROBATION';
  } else if (lower.includes('không xác định thời hạn') || lower.includes('vô thời hạn')) {
    contractType = 'INDEFINITE';
  } else if (lower.includes('24 tháng') || lower.includes('hai tư tháng')) {
    contractType = 'FIXED_TERM_24M';
  } else if (lower.includes('phụ lục')) {
    contractType = 'ADDENDUM';
  }

  const lines = clean.split('\n').map((l) => l.trim()).filter(Boolean);
  const titleLine =
    lines.find((l) => /hợp đồng|phụ lục/i.test(l) && l.length <= 120) ??
    `${getContractTypeLabel(contractType)} (Nhập từ AI)`;

  function parseVndAmount(pattern: RegExp, fallback: number): number {
    for (const match of clean.matchAll(pattern)) {
      const rawNum = match[1].replace(/[.,\s]/g, '');
      const parsed = Number(rawNum);
      if (!Number.isFinite(parsed) || parsed <= 0) continue;
      if (/triệu/i.test(match[0]) && parsed < 1000) return parsed * 1_000_000;
      if (parsed >= 500_000) return parsed;
    }
    return fallback;
  }

  const baseSalary = parseVndAmount(
    /(?:lương\s*(?:cơ bản|chính|thử việc|mới)?|mức lương)[^\d]{0,30}(\d[\d.,\s]{1,14})\s*(?:đồng|vnd|vnđ|đ|triệu)?/gi,
    contractType === 'PROBATION' ? 18_000_000 : 25_000_000,
  );
  const allowance = parseVndAmount(
    /(?:phụ cấp)[^\d]{0,25}(\d[\d.,\s]{1,12})\s*(?:đồng|vnd|vnđ|đ|triệu)?/gi,
    2_000_000,
  );

  const posMatch = clean.match(/(?:chức danh|vị trí(?:\s*công việc)?)[:\-\s]+([^\n;]{3,70})/i);
  const locMatch = clean.match(/(?:địa điểm làm việc|nơi làm việc)[:\-\s]+([^\n;]{3,80})/i);

  const clauseBlocks: ContractClause[] = [];
  const clauseRegex = /(Điều\s+\d+[^\n:]*[:.]?[^\n]*)\n([\s\S]*?)(?=\nĐiều\s+\d+|\s*$)/gi;
  let match: RegExpExecArray | null;
  while ((match = clauseRegex.exec(clean)) !== null && clauseBlocks.length < 10) {
    const clauseTitle = match[1].trim();
    const clauseBody = match[2].replace(/\s+/g, ' ').trim();
    if (clauseTitle && clauseBody) {
      clauseBlocks.push({ id: `imp-c-${clauseBlocks.length + 1}`, title: clauseTitle, content: clauseBody });
    }
  }

  const clauses = clauseBlocks.length > 0 ? clauseBlocks : getDefaultClauses(contractType);
  const today = new Date().toISOString().slice(0, 10);
  const endDefault =
    contractType === 'INDEFINITE'
      ? null
      : new Date(
          Date.now() + (contractType === 'PROBATION' ? 60 : contractType === 'FIXED_TERM_24M' ? 730 : 365) * 86400_000,
        )
          .toISOString()
          .slice(0, 10);

  const riskNotes: string[] = [];
  if (!lower.includes('bảo mật') && !lower.includes('nda')) {
    riskNotes.push('Văn bản tải lên chưa thấy điều khoản Bảo mật (NDA) — nên dùng Smart Redline bổ sung.');
  }
  if (!lower.includes('bhxh') && contractType !== 'PROBATION') {
    riskNotes.push('Cần kiểm tra lại điều khoản trích đóng BHXH/BHYT/BHTN trong văn bản gốc.');
  }

  return {
    advisoryOnly: true,
    provider: 'rule-engine',
    confidence: clauseBlocks.length > 0 ? 'high' : 'medium',
    extracted: {
      title: titleLine,
      contractType,
      position: posMatch ? posMatch[1].trim() : 'Chuyên viên',
      workLocation: locMatch ? locMatch[1].trim() : 'TP. Hồ Chí Minh / Hybrid',
      baseSalary,
      allowance,
      workingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
      startDate: today,
      endDate: endDefault,
      clauses,
      notes: 'Được bóc tách tự động bởi Smart Contract AI Import — HR vui lòng rà soát trước khi lưu.',
    },
    riskNotes,
  };
}

const VALID_IMPORT_TYPES: ContractType[] = [
  'PROBATION',
  'FIXED_TERM_12M',
  'FIXED_TERM_24M',
  'INDEFINITE',
  'SALARY_INCREASE',
  'ADDENDUM',
];

function normalizeGeminiExtractedDraft(
  parsed: (Partial<ExtractedContractDraftResult['extracted']> & { riskNotes?: string[] }) | null,
  baseline: ExtractedContractDraftResult,
): ExtractedContractDraftResult {
  if (
    parsed &&
    typeof parsed.title === 'string' &&
    Array.isArray(parsed.clauses) &&
    parsed.clauses.length > 0
  ) {
    const ct =
      parsed.contractType && VALID_IMPORT_TYPES.includes(parsed.contractType)
        ? parsed.contractType
        : baseline.extracted.contractType;
    return {
      advisoryOnly: true,
      provider: 'gemini',
      confidence: 'high',
      extracted: {
        title: parsed.title,
        contractType: ct,
        position: parsed.position || baseline.extracted.position,
        workLocation: parsed.workLocation || baseline.extracted.workLocation,
        baseSalary:
          typeof parsed.baseSalary === 'number' && parsed.baseSalary > 0
            ? Math.round(parsed.baseSalary)
            : baseline.extracted.baseSalary,
        allowance:
          typeof parsed.allowance === 'number' && parsed.allowance >= 0
            ? Math.round(parsed.allowance)
            : baseline.extracted.allowance,
        workingHours: parsed.workingHours || baseline.extracted.workingHours,
        startDate: parsed.startDate || baseline.extracted.startDate,
        endDate: ct === 'INDEFINITE' ? null : (parsed.endDate ?? baseline.extracted.endDate),
        clauses: parsed.clauses.map((c, idx) => ({
          id: c.id || `ai-imp-${idx + 1}`,
          title: c.title || `Điều ${idx + 1}`,
          content: c.content || '',
        })),
        notes: baseline.extracted.notes,
      },
      riskNotes: Array.isArray(parsed.riskNotes) ? parsed.riskNotes : baseline.riskNotes,
    };
  }
  return baseline;
}

const IMPORT_EXTRACT_PROMPT =
  'Bạn là AI bóc tách hợp đồng lao động Việt Nam. Hãy đọc văn bản hợp đồng và trích xuất cấu trúc JSON thuần:\n' +
  '{"title": string, "contractType": "PROBATION"|"FIXED_TERM_12M"|"FIXED_TERM_24M"|"INDEFINITE"|"SALARY_INCREASE"|"ADDENDUM", "position": string, "workLocation": string, "baseSalary": number, "allowance": number, "workingHours": string, "startDate": "YYYY-MM-DD", "endDate": "YYYY-MM-DD"|null, "clauses": [{"id": string, "title": string, "content": string}], "riskNotes": [string]}';

export async function extractContractDraftFromText(
  rawText: string,
  actorRole?: Role,
): Promise<ExtractedContractDraftResult> {
  const baseline = parseRuleBasedContractText(rawText);
  const prompt = `${IMPORT_EXTRACT_PROMPT}\nVăn bản nguồn:\n${rawText.slice(0, 14_000)}`;

  const parsed = await callGeminiJson<
    Partial<ExtractedContractDraftResult['extracted']> & { riskNotes?: string[] }
  >(prompt, 12000, { feature: 'contract_import_text', actorRole });

  return normalizeGeminiExtractedDraft(parsed, baseline);
}

export async function extractContractDraftFromPdfScan(
  pdfBuffer: Buffer,
  actorRole?: Role,
): Promise<ExtractedContractDraftResult> {
  const baseline = parseRuleBasedContractText(
    'Hợp đồng Lao động 12 tháng (Bóc tách PDF Scan)\nĐiều 1. Công việc và địa điểm làm việc\nThực hiện công việc theo thỏa thuận.',
  );

  const parsed = await callGeminiMultimodalJson<
    Partial<ExtractedContractDraftResult['extracted']> & { riskNotes?: string[] }
  >(
    [
      { text: `${IMPORT_EXTRACT_PROMPT}\nHãy OCR trực tiếp các trang PDF scan đính kèm.` },
      { inlineData: { mimeType: 'application/pdf', data: pdfBuffer.toString('base64') } },
    ],
    20000,
    { feature: 'contract_import_pdf_vision', actorRole },
  );

  return normalizeGeminiExtractedDraft(parsed, baseline);
}

export interface DeptHeadAiAssistResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  recommendedDecision: 'APPROVE_RENEWAL' | 'RECOMMEND_TERMINATION';
  suggestedNote: string;
  salaryGuidance: string;
}

export async function suggestDeptHeadEvaluationWithAi(input: {
  contractCode: string;
  contractType: ContractType;
  position: string;
  departmentName: string;
  baseSalary: number;
  allowance: number;
  daysUntilExpiry: number | null;
  priorFixedCount: number;
  actorRole: Role;
}): Promise<DeptHeadAiAssistResult> {
  const salaryNote =
    input.priorFixedCount >= 2
      ? 'Lưu ý Điều 20 BLLĐ 2019: nếu tái ký lần này có thể cần chuyển sang Hợp đồng Không xác định thời hạn.'
      : `Mức lương CB hiện tại ${formatCurrencyVnd(input.baseSalary)} + phụ cấp ${formatCurrencyVnd(input.allowance)} — nếu đạt KPI có thể đề xuất HR tăng thêm 8–12%.`;

  const baseline: DeptHeadAiAssistResult = {
    advisoryOnly: true,
    provider: 'rule-engine',
    recommendedDecision: 'APPROVE_RENEWAL',
    suggestedNote: `Nhân sự vị trí ${input.position} (${input.departmentName}) hoàn thành tốt mục tiêu công việc giai đoạn vừa qua. Đề xuất HR chuẩn bị phương án gia hạn trước mốc ${input.daysUntilExpiry ?? 30} ngày và xem xét điều chỉnh thu nhập theo đánh giá KPI.`,
    salaryGuidance: salaryNote,
  };

  const prompt = [
    'Bạn là trợ lý quản trị nhân sự hỗ trợ Trưởng bộ phận viết nhận xét tái ký hợp đồng.',
    'Trả về JSON thuần:',
    '{"recommendedDecision": "APPROVE_RENEWAL"|"RECOMMEND_TERMINATION", "suggestedNote": string, "salaryGuidance": string}',
    `Hợp đồng: ${input.contractCode} (${getContractTypeLabel(input.contractType)}), Vị trí: ${input.position}, Phòng: ${input.departmentName}`,
    `Lương CB: ${input.baseSalary} VND, Phụ cấp: ${input.allowance} VND, Còn hạn: ${input.daysUntilExpiry ?? 'N/A'} ngày, Số HĐ XĐTH trước đó: ${input.priorFixedCount}`,
  ].join('\n');

  const parsed = await callGeminiJson<Partial<DeptHeadAiAssistResult>>(prompt, 12000, {
    feature: 'dept_head_renewal_assist',
    actorRole: input.actorRole,
  });

  if (parsed && typeof parsed.suggestedNote === 'string' && parsed.suggestedNote.trim()) {
    return {
      advisoryOnly: true,
      provider: 'gemini',
      recommendedDecision:
        parsed.recommendedDecision === 'RECOMMEND_TERMINATION'
          ? 'RECOMMEND_TERMINATION'
          : 'APPROVE_RENEWAL',
      suggestedNote: parsed.suggestedNote.trim(),
      salaryGuidance: parsed.salaryGuidance ?? baseline.salaryGuidance,
    };
  }

  return baseline;
}

export interface EmployeePlainDigest {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  headline: string;
  bulletPoints: string[];
}

export async function generateEmployeePlainDigest(input: {
  contractCode: string;
  title: string;
  contractType: ContractType;
  position: string;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clauses: ContractClause[];
  actorRole: Role;
}): Promise<EmployeePlainDigest> {
  const gross = input.baseSalary + input.allowance;
  const bhxhEst =
    input.contractType === 'PROBATION' ? 0 : Math.round(input.baseSalary * 0.105);
  const netBeforeTaxEst = gross - bhxhEst;
  const noticeDays =
    input.contractType === 'PROBATION'
      ? 'Không cần báo trước (Điều 27 BLLĐ 2019)'
      : input.contractType === 'INDEFINITE'
        ? 'Ít nhất 45 ngày trước khi nghỉ (Điều 35 BLLĐ 2019)'
        : 'Ít nhất 30 ngày trước khi nghỉ (Điều 35 BLLĐ 2019)';

  const baseline: EmployeePlainDigest = {
    advisoryOnly: true,
    provider: 'rule-engine',
    headline: `Tóm tắt dễ hiểu trước khi ký: ${input.title}`,
    bulletPoints: [
      `Thu nhập thỏa thuận: Lương CB ${formatCurrencyVnd(input.baseSalary)} + Phụ cấp ${formatCurrencyVnd(input.allowance)} = ${formatCurrencyVnd(gross)}/tháng (tạm tính sau trừ BHXH 10,5%: ~${formatCurrencyVnd(netBeforeTaxEst)} chưa gồm thuế TNCN nếu có).`,
      `Thời hạn & Quyền đơn phương chấm dứt: Từ ${input.startDate.toISOString().slice(0, 10)} đến ${input.endDate ? input.endDate.toISOString().slice(0, 10) : 'Không xác định thời hạn'} · Nghỉ việc báo trước: ${noticeDays}.`,
      `Điều khoản cần lưu ý: ${input.clauses.map((c) => c.title).slice(0, 3).join('; ')}.`,
      'Chữ ký điện tử của bạn sẽ gắn kèm mã băm SHA-256 bất biến — không ai có thể tự ý sửa điều khoản sau khi ký.',
    ],
  };

  const prompt = [
    'Bạn là trợ lý AI giải thích hợp đồng lao động bằng tiếng Việt giản dị, dễ hiểu cho Người lao động trước khi ký xác nhận.',
    'Trả về JSON thuần:',
    '{"headline": string, "bulletPoints": [string]} (tối đa 4 gạch đầu dòng súc tích, nêu rõ số tiền, thời hạn, quyền báo trước, lưu ý NDA/BHXH)',
    `HĐ: ${input.contractCode} - ${input.title} (${getContractTypeLabel(input.contractType)})`,
    `Vị trí: ${input.position}, Lương CB: ${input.baseSalary} VND, Phụ cấp: ${input.allowance} VND`,
    `Thời hạn: ${input.startDate.toISOString().slice(0, 10)} -> ${input.endDate ? input.endDate.toISOString().slice(0, 10) : 'Không thời hạn'}`,
    `Điều khoản: ${JSON.stringify(input.clauses)}`,
  ].join('\n');

  const parsed = await callGeminiJson<Partial<EmployeePlainDigest>>(prompt, 12000, {
    feature: 'employee_plain_digest',
    actorRole: input.actorRole,
  });

  if (parsed && Array.isArray(parsed.bulletPoints) && parsed.bulletPoints.length > 0) {
    return {
      advisoryOnly: true,
      provider: 'gemini',
      headline: parsed.headline ?? baseline.headline,
      bulletPoints: parsed.bulletPoints.slice(0, 4),
    };
  }

  return baseline;
}
