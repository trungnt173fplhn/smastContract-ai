import type { ContractType, PolicyImpactLevel } from '@prisma/client';
import { callGeminiJson } from '@/core/ai/gemini-client';
import type { PolicyAiAnalysisResult } from './policy-radar.types';

function runRuleBasedPolicyAnalysis(input: {
  title: string;
  authority: string;
  rawSummary: string;
}): PolicyAiAnalysisResult {
  const text = `${input.title} ${input.rawSummary}`.toLowerCase();
  const affectedClauses = new Set<string>();
  const affectedTypes = new Set<ContractType>();
  const checklist: string[] = [];
  let impactLevel: PolicyImpactLevel = 'LOW';

  if (text.includes('lương tối thiểu') || text.includes('mức lương') || text.includes('tiền lương')) {
    impactLevel = 'HIGH';
    affectedClauses.add('Điều 2. Lương, phụ cấp và chế độ phúc lợi');
    affectedTypes.add('PROBATION');
    affectedTypes.add('FIXED_TERM_12M');
    affectedTypes.add('FIXED_TERM_24M');
    affectedTypes.add('SALARY_INCREASE');
    affectedTypes.add('ADDENDUM');
    checklist.push('Đối chiếu sàn lương tối thiểu vùng trong các mẫu HĐLĐ và phụ lục điều chỉnh lương.');
  }

  if (
    text.includes('bhxh') ||
    text.includes('bảo hiểm xã hội') ||
    text.includes('bhyt') ||
    text.includes('bhtn')
  ) {
    impactLevel = 'HIGH';
    affectedClauses.add('Điều 2. Lương, phụ cấp và chế độ phúc lợi');
    affectedTypes.add('FIXED_TERM_12M');
    affectedTypes.add('FIXED_TERM_24M');
    affectedTypes.add('INDEFINITE');
    checklist.push('Rà soát tỷ lệ trích đóng BHXH/BHYT/BHTN và căn cứ tính đóng bảo hiểm trong mẫu HĐLĐ.');
  }

  if (text.includes('thử việc') || text.includes('hợp đồng lao động') || text.includes('tái ký')) {
    if (impactLevel === 'LOW') impactLevel = 'MEDIUM';
    affectedClauses.add('Điều 5. Gia hạn, tái ký và chấm dứt hợp đồng');
    affectedTypes.add('PROBATION');
    affectedTypes.add('FIXED_TERM_12M');
    checklist.push('Cập nhật quy định thời hạn thử việc và thời hạn báo trước khi chấm dứt/tái ký.');
  }

  if (text.includes('thời giờ làm việc') || text.includes('nghỉ phép') || text.includes('làm thêm')) {
    if (impactLevel === 'LOW') impactLevel = 'MEDIUM';
    affectedClauses.add('Điều 3. Thời giờ làm việc và nghỉ ngơi');
    affectedTypes.add('FIXED_TERM_12M');
    affectedTypes.add('INDEFINITE');
    checklist.push('Kiểm tra trần giờ làm thêm và điều khoản nghỉ ngơi trong mẫu HĐLĐ.');
  }

  if (affectedClauses.size === 0) {
    affectedClauses.add('Điều khoản chung / Tham khảo tuân thủ');
    affectedTypes.add('FIXED_TERM_12M');
    checklist.push('HR lưu hồ sơ tham khảo và đối chiếu văn bản gốc nếu liên quan quy chế nội bộ.');
  }

  const clauseList = Array.from(affectedClauses);
  const typeList = Array.from(affectedTypes);

  return {
    advisoryOnly: true,
    provider: 'rule-engine',
    impactLevel,
    affectedContractTypes: typeList,
    affectedClauses: clauseList,
    summary: `Chính sách từ ${input.authority} có mức tác động ${impactLevel} tới ${clauseList.join(', ')}.`,
    recommendedClauseChanges:
      impactLevel === 'HIGH'
        ? `Cập nhật mẫu điều khoản "${clauseList[0]}" để phản ánh quy định mới từ "${input.title}", áp dụng cho các hợp đồng ký mới và bản gia hạn sắp tới.`
        : `Bổ sung dẫn chiếu văn bản "${input.title}" vào phần ghi chú tuân thủ của mẫu hợp đồng.`,
    actionChecklist: checklist,
    analyzedAt: new Date().toISOString(),
  };
}

export async function analyzePolicyImpactWithAi(input: {
  title: string;
  authority: string;
  rawSummary: string;
  sourceUrl: string;
  templateSummaries: Array<{ code: string; name: string; contractType: ContractType }>;
}): Promise<PolicyAiAnalysisResult> {
  const baseline = runRuleBasedPolicyAnalysis(input);

  const prompt = [
    'Bạn là cố vấn pháp chế lao động & BHXH Việt Nam cho hệ thống Smart Contract AI.',
    'Hãy phân tích bản tin chính sách dưới đây có tác động như thế nào tới các mẫu Hợp đồng lao động hiện tại và trả về JSON thuần:',
    '{"impactLevel":"HIGH"|"MEDIUM"|"LOW"|"NONE","affectedContractTypes":["PROBATION"|"FIXED_TERM_12M"|"FIXED_TERM_24M"|"INDEFINITE"|"SALARY_INCREASE"|"ADDENDUM"],"affectedClauses":[string],"summary":string,"recommendedClauseChanges":string,"actionChecklist":[string]}',
    `Nguồn: ${input.authority} (${input.sourceUrl})`,
    `Tiêu đề: ${input.title}`,
    `Tóm tắt: ${input.rawSummary}`,
    `Các mẫu HĐ hiện có: ${JSON.stringify(input.templateSummaries)}`,
  ].join('\n');

  const parsed = await callGeminiJson<Partial<PolicyAiAnalysisResult>>(prompt);
  if (
    parsed &&
    parsed.impactLevel &&
    typeof parsed.summary === 'string' &&
    Array.isArray(parsed.affectedClauses)
  ) {
    return {
      advisoryOnly: true,
      provider: 'gemini',
      impactLevel: parsed.impactLevel,
      affectedContractTypes: Array.isArray(parsed.affectedContractTypes)
        ? parsed.affectedContractTypes
        : baseline.affectedContractTypes,
      affectedClauses: parsed.affectedClauses,
      summary: parsed.summary,
      recommendedClauseChanges:
        parsed.recommendedClauseChanges ?? baseline.recommendedClauseChanges,
      actionChecklist: Array.isArray(parsed.actionChecklist)
        ? parsed.actionChecklist
        : baseline.actionChecklist,
      analyzedAt: new Date().toISOString(),
    };
  }

  return baseline;
}
