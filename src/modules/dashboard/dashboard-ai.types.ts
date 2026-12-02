import type { Role } from '@prisma/client';

export interface RoleScopedDashboardAiResult {
  advisoryOnly: true;
  provider: 'gemini' | 'rule-engine';
  scopeLabel: string;
  answer: string;
  highlights: string[];
  suggestedPrompts: string[];
}

export function getSuggestedDashboardPromptsForRole(role: Role): string[] {
  if (role === 'EMPLOYEE') {
    return [
      'Hợp đồng của tôi còn bao nhiêu ngày hết hạn?',
      'Ước tính thu nhập & mức trích BHXH hàng tháng của tôi?',
      'Quyền lợi khi nghỉ việc hoặc gia hạn hợp đồng của tôi?',
    ];
  }
  if (role === 'DEPT_HEAD') {
    return [
      'Phòng ban tôi có bao nhiêu hợp đồng sắp hết hạn mốc 3/30/45 ngày?',
      'Tổng quỹ lương các hợp đồng đang hiệu lực trong phòng ban tôi?',
      'Những nhân sự nào trong phòng cần tôi gửi đánh giá tái ký?',
    ];
  }
  return [
    'Ước tính quỹ lương hàng tháng và biến động nếu duyệt hết HĐ chờ ký?',
    'Có hợp đồng nào đang ở mốc khẩn cấp 3 ngày hoặc rủi ro Điều 20 BLLĐ?',
    'Tóm tắt tình hình Policy Radar & mẫu hợp đồng cần rà soát?',
  ];
}
