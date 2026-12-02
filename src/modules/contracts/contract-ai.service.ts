import type { ContractStatus, ContractType, Role } from '@prisma/client';
import { callGeminiJson } from '@/core/ai/gemini-client';
import {
  formatCurrencyVnd,
  getContractTypeLabel,
  parseClausesJson,
  type ContractDiffItem,
} from './contract.domain';

export interface HistoryContractSummary {
  id: string;
  contractCode: string;
  version: number;
  contractType: ContractType;
  status: ContractStatus;
  position: string;
  baseSalary: number;
}

export interface AiClauseFinding {
  clauseRef: string;
  riskLevel: 'low' | 'medium' | 'high';
  title: string;
  explanation: string;
  recommendation: string;
  legalBasis?: string;
}

export interface AiContractReviewResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  overallScore: number;
  overallRisk: 'low' | 'medium' | 'high';
  summary: string;
  findings: AiClauseFinding[];
  analyzedAt: string;
}

function runRuleBasedReview(input: {
  title: string;
  contractType: ContractType;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clausesJson: string;
  diffs?: ContractDiffItem[];
}): AiContractReviewResult {
  const clauses = parseClausesJson(input.clausesJson);
  const findings: AiClauseFinding[] = [];
  let score = 95;

  if (input.contractType === 'PROBATION' && input.endDate) {
    const durationDays = Math.ceil(
      (input.endDate.getTime() - input.startDate.getTime()) / (1000 * 60 * 60 * 24),
    );
    if (durationDays > 60) {
      score -= 20;
      findings.push({
        clauseRef: 'Thời hạn thử việc',
        riskLevel: 'high',
        title: 'Thời gian thử việc vượt quá 60 ngày',
        explanation: `Thời hạn thử việc hiện tại là ${durationDays} ngày. Theo Điều 25 Bộ luật Lao động 2019, thử việc tối đa 60 ngày đối với công việc cần trình độ cao đẳng trở lên.`,
        recommendation:
          'Điều chỉnh ngày kết thúc thử việc về tối đa 60 ngày (hoặc 180 ngày nếu là chức danh quản lý doanh nghiệp).',
      });
    }
  }

  if (
    input.contractType !== 'INDEFINITE' &&
    input.contractType !== 'SALARY_INCREASE' &&
    input.contractType !== 'ADDENDUM' &&
    !input.endDate
  ) {
    score -= 18;
    findings.push({
      clauseRef: 'Thời hạn hợp đồng',
      riskLevel: 'high',
      title: 'Thiếu ngày kết thúc cho hợp đồng xác định thời hạn',
      explanation: `${getContractTypeLabel(input.contractType)} cần ngày hết hạn rõ ràng để hệ thống theo dõi mốc nhắc 45/30/3 ngày.`,
      recommendation: 'Bổ sung ngày kết thúc hợp đồng trước khi trình Giám đốc ký số.',
    });
  }

  if (input.contractType === 'SALARY_INCREASE') {
    findings.push({
      clauseRef: 'Điều 2. Điều chỉnh lương & BHXH',
      riskLevel: 'low',
      title: 'Lưu ý cập nhật mức đóng BHXH theo mức lương tăng mới',
      explanation:
        'Hợp đồng / Phụ lục tăng lương làm thay đổi căn cứ đóng BHXH, BHYT, BHTN từ tháng hiệu lực.',
      recommendation:
        'Đảm bảo HR khai báo điều chỉnh mức đóng BHXH trên hệ thống D02-LT sau khi Giám đốc & Nhân viên ký số.',
    });
  }

  if (input.baseSalary < 5_000_000) {
    score -= 12;
    findings.push({
      clauseRef: 'Điều 2. Lương & Phụ cấp',
      riskLevel: 'medium',
      title: 'Mức lương cơ bản cần đối chiếu lương tối thiểu vùng',
      explanation: `Mức lương đang ghi nhận là ${formatCurrencyVnd(input.baseSalary)}. Cần xác nhận phù hợp mức lương tối thiểu vùng I/II.`,
      recommendation: 'Kiểm tra lại phụ lục lương hoặc ghi rõ phụ cấp đi kèm.',
    });
  }

  const joinedText = clauses.map((c) => `${c.title} ${c.content}`.toLowerCase()).join(' ');
  if (!joinedText.includes('bảo mật') && !joinedText.includes('nda')) {
    score -= 10;
    findings.push({
      clauseRef: 'Điều khoản Bảo mật',
      riskLevel: 'medium',
      title: 'Chưa thấy điều khoản Bảo mật thông tin (NDA)',
      explanation: 'Hợp đồng chưa nêu cam kết bảo mật dữ liệu nhân sự/khách hàng và sở hữu trí tuệ.',
      recommendation: 'Thêm điều khoản NDA và nghĩa vụ bảo mật sau khi nghỉ việc.',
    });
  }

  if (!joinedText.includes('bhxh') && input.contractType !== 'PROBATION') {
    score -= 8;
    findings.push({
      clauseRef: 'Chế độ Bảo hiểm',
      riskLevel: 'medium',
      title: 'Chưa đề cập rõ BHXH / BHYT / BHTN',
      explanation: 'Hợp đồng lao động chính thức từ 1 tháng trở lên cần quy định rõ nghĩa vụ đóng bảo hiểm bắt buộc.',
      recommendation: 'Bổ sung cam kết tham gia BHXH, BHYT, BHTN theo tỷ lệ luật định.',
    });
  }

  if (input.diffs?.some((d) => d.impact === 'warning')) {
    score -= 10;
    findings.push({
      clauseRef: 'So sánh gia hạn',
      riskLevel: 'high',
      title: 'Phát hiện điều chỉnh giảm quyền lợi khi gia hạn',
      explanation: 'Bản gia hạn do HR chỉnh sửa có chỉ tiêu lương hoặc phụ cấp thấp hơn hợp đồng trước đó.',
      recommendation: 'Đính kèm biên bản thỏa thuận với người lao động trước khi trình Giám đốc ký số.',
    });
  }

  if (findings.length === 0) {
    findings.push({
      clauseRef: 'Tổng thể hợp đồng',
      riskLevel: 'low',
      title: 'Cấu trúc điều khoản đạt chuẩn tuân thủ',
      explanation:
        'Hợp đồng có đầy đủ thông tin công việc, lương/phụ cấp, thời giờ làm việc, bảo mật NDA và điều khoản nhắc tái ký 45/30/3 ngày.',
      recommendation: 'Sẵn sàng trình Giám đốc phê duyệt và ký số điện tử.',
    });
  }

  const clampedScore = Math.max(40, Math.min(99, score));
  const overallRisk: AiContractReviewResult['overallRisk'] = findings.some(
    (f) => f.riskLevel === 'high',
  )
    ? 'high'
    : findings.some((f) => f.riskLevel === 'medium')
      ? 'medium'
      : 'low';

  return {
    advisoryOnly: true,
    provider: 'rule-engine',
    overallScore: clampedScore,
    overallRisk,
    summary:
      overallRisk === 'low'
        ? `Hợp đồng đạt ${clampedScore}/100 điểm tuân thủ. Không phát hiện xung đột pháp lý trọng yếu.`
        : `Hợp đồng đạt ${clampedScore}/100 điểm. AI phát hiện ${findings.length} điểm cần HR/Giám đốc xem xét trước khi ký số.`,
    findings,
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Evaluates cross-version compliance rules under Vietnam Labor Code 2019 (Điều 20, Điều 25)
 * across an employee's historical contracts.
 */
export function evaluateLineageCompliance(
  current: {
    contractType: ContractType;
    position: string;
    baseSalary: number;
  },
  history: HistoryContractSummary[],
): AiClauseFinding[] {
  const lineageFindings: AiClauseFinding[] = [];
  if (!history.length) return lineageFindings;

  const fixedTermTypes: ContractType[] = ['FIXED_TERM_12M', 'FIXED_TERM_24M'];
  const priorFixedCount = history.filter(
    (h) => fixedTermTypes.includes(h.contractType) && h.status !== 'DRAFT' && h.status !== 'REJECTED',
  ).length;

  if (fixedTermTypes.includes(current.contractType) && priorFixedCount >= 2) {
    lineageFindings.push({
      clauseRef: 'Loại hợp đồng (Xuyên phiên bản)',
      riskLevel: 'high',
      title: 'Vi phạm tiềm ẩn Điều 20 BLLĐ 2019 (Tái ký XĐTH lần 3)',
      explanation: `Nhân sự đã có ${priorFixedCount} hợp đồng xác định thời hạn trước đó. Theo Khoản 2 Điều 20 Bộ luật Lao động 2019, khi ký tiếp lần thứ 3 phải chuyển sang Hợp đồng Không xác định thời hạn.`,
      recommendation: 'Đổi loại hợp đồng sang Hợp đồng Lao động Không xác định thời hạn (INDEFINITE).',
      legalBasis: 'Điều 20 Bộ luật Lao động 2019',
    });
  }

  const hadPriorWork = history.some(
    (h) =>
      (h.contractType === 'PROBATION' ||
        fixedTermTypes.includes(h.contractType) ||
        h.contractType === 'INDEFINITE') &&
      h.status !== 'DRAFT' &&
      h.status !== 'REJECTED' &&
      h.position.toLowerCase() === current.position.toLowerCase(),
  );
  if (current.contractType === 'PROBATION' && hadPriorWork) {
    lineageFindings.push({
      clauseRef: 'Loại hợp đồng (Điều kiện Thử việc)',
      riskLevel: 'high',
      title: 'Cảnh báo Điều 25 BLLĐ 2019 — Ký thử việc lặp lại cùng vị trí',
      explanation: `Nhân sự đã có tiền sử thử việc hoặc hợp đồng chính thức ở vị trí "${current.position}". Pháp luật chỉ cho phép thử việc 1 lần đối với 1 công việc.`,
      recommendation: 'Chuyển sang Hợp đồng Lao động chính thức thay vì thử việc lần 2.',
      legalBasis: 'Điều 25 Bộ luật Lao động 2019',
    });
  }

  if (current.contractType === 'SALARY_INCREASE') {
    const activeBase = history.find(
      (h) => (h.status === 'ACTIVE' || h.status === 'EXPIRING_SOON') && h.baseSalary > 0,
    );
    if (activeBase && current.baseSalary <= activeBase.baseSalary) {
      lineageFindings.push({
        clauseRef: 'Điều chỉnh lương (Tăng lương)',
        riskLevel: 'high',
        title: 'Mức lương mới không cao hơn hợp đồng đang hiệu lực',
        explanation: `HĐ hiện hành (${activeBase.contractCode}) đang có lương CB ${formatCurrencyVnd(activeBase.baseSalary)}, trong khi phụ lục tăng lương ghi ${formatCurrencyVnd(current.baseSalary)}.`,
        recommendation: 'Kiểm tra lại con số lương cơ bản mới trước khi trình Giám đốc ký số.',
        legalBasis: 'Điều 33 Bộ luật Lao động 2019',
      });
    }
  }

  return lineageFindings;
}

export async function analyzeContractWithAi(input: {
  title: string;
  contractType: ContractType;
  position: string;
  baseSalary: number;
  allowance: number;
  startDate: Date;
  endDate: Date | null;
  clausesJson: string;
  diffs?: ContractDiffItem[];
  history?: HistoryContractSummary[];
  actorRole?: Role;
}): Promise<AiContractReviewResult> {
  const baseline = runRuleBasedReview(input);
  const lineageFindings = evaluateLineageCompliance(
    {
      contractType: input.contractType,
      position: input.position,
      baseSalary: input.baseSalary,
    },
    input.history ?? [],
  );

  const prompt = [
    'Bạn là trợ lý pháp chế AI chuyên về Bộ luật Lao động Việt Nam 2019.',
    'Hãy phân tích ngắn gọn hợp đồng dưới đây và trả về JSON thuần với cấu trúc:',
    '{"overallScore": number, "overallRisk": "low"|"medium"|"high", "summary": string, "findings": [{"clauseRef": string, "riskLevel": "low"|"medium"|"high", "title": string, "explanation": string, "recommendation": string, "legalBasis": string}]}',
    `Tiêu đề: ${input.title}`,
    `Loại HĐ: ${getContractTypeLabel(input.contractType)}`,
    `Chức danh: ${input.position}`,
    `Lương cơ bản: ${input.baseSalary} VND, Phụ cấp: ${input.allowance} VND`,
    `Từ ${input.startDate.toISOString().slice(0, 10)} đến ${input.endDate ? input.endDate.toISOString().slice(0, 10) : 'Không thời hạn'}`,
    `Điều khoản: ${input.clausesJson}`,
    input.diffs?.length ? `Thay đổi khi gia hạn: ${JSON.stringify(input.diffs)}` : '',
    input.history?.length ? `Lịch sử HĐ trước đó của NLĐ: ${JSON.stringify(input.history)}` : '',
  ].join('\n');

  const parsed = await callGeminiJson<Partial<AiContractReviewResult>>(prompt, 12000, {
    feature: 'contract_ai_review',
    actorRole: input.actorRole,
  });

  const baseResult: AiContractReviewResult =
    parsed &&
    typeof parsed.overallScore === 'number' &&
    typeof parsed.summary === 'string' &&
    Array.isArray(parsed.findings) &&
    parsed.findings.length > 0
      ? {
          advisoryOnly: true,
          provider: 'gemini',
          overallScore: Math.max(0, Math.min(100, Math.round(parsed.overallScore))),
          overallRisk:
            parsed.overallRisk === 'high' || parsed.overallRisk === 'medium'
              ? parsed.overallRisk
              : 'low',
          summary: parsed.summary,
          findings: parsed.findings,
          analyzedAt: new Date().toISOString(),
        }
      : baseline;

  if (lineageFindings.length === 0) {
    return baseResult;
  }

  const combinedFindings = [...lineageFindings, ...baseResult.findings];
  const penalty = lineageFindings.length * 18;
  return {
    ...baseResult,
    overallScore: Math.max(35, baseResult.overallScore - penalty),
    overallRisk: 'high',
    summary: `Phát hiện ${lineageFindings.length} cảnh báo pháp lý xuyên phiên bản (BLLĐ 2019). ${baseResult.summary}`,
    findings: combinedFindings,
  };
}
