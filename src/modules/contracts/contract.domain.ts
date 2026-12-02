import type { ContractStatus, ContractType } from '@prisma/client';
import { z } from 'zod';

export const CONTRACT_TYPE_VALUES = [
  'PROBATION',
  'FIXED_TERM_12M',
  'FIXED_TERM_24M',
  'INDEFINITE',
  'SALARY_INCREASE',
  'ADDENDUM',
] as const;

export const ContractTypeSchema = z.enum(CONTRACT_TYPE_VALUES);

export interface ContractClause {
  id: string;
  title: string;
  content: string;
}

export interface ContractDiffItem {
  field: string;
  label: string;
  oldValue: string;
  newValue: string;
  impact: 'neutral' | 'positive' | 'warning';
}

export const EXPIRY_MILESTONES = [45, 30, 3] as const;
export type ExpiryMilestone = (typeof EXPIRY_MILESTONES)[number];

export function canMutateContractInPlace(status: ContractStatus): boolean {
  return status === 'DRAFT' || status === 'REJECTED';
}

export function computeDaysUntilExpiry(endDate: Date | null, now = new Date()): number | null {
  if (!endDate) return null;
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfEnd = new Date(endDate.getFullYear(), endDate.getMonth(), endDate.getDate()).getTime();
  return Math.ceil((startOfEnd - startOfToday) / (1000 * 60 * 60 * 24));
}

export function getMilestoneBucket(daysRemaining: number | null): ExpiryMilestone | null {
  if (daysRemaining === null || daysRemaining < 0) return null;
  if (daysRemaining <= 3) return 3;
  if (daysRemaining <= 30) return 30;
  if (daysRemaining <= 45) return 45;
  return null;
}

export function formatCurrencyVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN', {
    style: 'currency',
    currency: 'VND',
    maximumFractionDigits: 0,
  }).format(amount);
}

export function getContractCategory(
  type: ContractType,
): 'PROBATION' | 'LABOR' | 'SALARY_INCREASE' {
  if (type === 'PROBATION') return 'PROBATION';
  if (type === 'SALARY_INCREASE') return 'SALARY_INCREASE';
  return 'LABOR';
}

export function getContractTypeLabel(type: ContractType): string {
  switch (type) {
    case 'PROBATION':
      return 'Hợp đồng Thử việc';
    case 'FIXED_TERM_12M':
      return 'Hợp đồng Lao động (12 tháng)';
    case 'FIXED_TERM_24M':
      return 'Hợp đồng Lao động (24 tháng)';
    case 'INDEFINITE':
      return 'Hợp đồng Lao động (Không thời hạn)';
    case 'SALARY_INCREASE':
      return 'Hợp đồng / Phụ lục Tăng lương';
    case 'ADDENDUM':
      return 'Phụ lục Gia hạn / Điều chỉnh HĐLĐ';
  }
}

export function getDefaultClauses(type: ContractType): ContractClause[] {
  if (type === 'SALARY_INCREASE') {
    return [
      {
        id: 'clause-1',
        title: 'Điều 1. Căn cứ điều chỉnh thu nhập',
        content:
          'Căn cứ Hợp đồng lao động hiện hành giữa Công ty và Người lao động, kết quả đánh giá năng lực/KPI định kỳ và đề xuất phê duyệt điều chỉnh lương.',
      },
      {
        id: 'clause-2',
        title: 'Điều 2. Mức lương và phụ cấp mới',
        content:
          'Kể từ ngày hiệu lực ghi trên hợp đồng/phụ lục này, Người lao động được áp dụng mức lương cơ bản và phụ cấp mới. Mức lương mới làm căn cứ đóng BHXH, BHYT, BHTN theo đúng quy định pháp luật.',
      },
      {
        id: 'clause-3',
        title: 'Điều 3. Bảo lưu các điều khoản khác',
        content:
          'Các nội dung khác về thời giờ làm việc, nghỉ phép, bảo mật thông tin (NDA) và thời hạn hợp đồng tại Hợp đồng lao động gốc tiếp tục giữ nguyên hiệu lực.',
      },
      {
        id: 'clause-4',
        title: 'Điều 4. Hiệu lực thi hành & Ký số',
        content:
          'Hợp đồng / Phụ lục tăng lương có hiệu lực sau khi được Giám đốc phê duyệt ký số điện tử và Người lao động xác nhận, được lưu trữ bất biến kèm mã SHA-256.',
      },
    ];
  }

  const isProbation = type === 'PROBATION';
  return [
    {
      id: 'clause-1',
      title: 'Điều 1. Công việc và địa điểm làm việc',
      content:
        'Người lao động thực hiện đúng chức danh chuyên môn, mô tả công việc và chịu sự điều phối trực tiếp của Trưởng bộ phận tại trụ sở công ty hoặc theo chính sách làm việc linh hoạt.',
    },
    {
      id: 'clause-2',
      title: 'Điều 2. Lương, phụ cấp và chế độ phúc lợi',
      content: isProbation
        ? 'Trong thời gian thử việc, Người lao động hưởng tối thiểu 85% mức lương chính thức tương ứng, thanh toán vào ngày 05 hàng tháng qua chuyển khoản ngân hàng.'
        : 'Người lao động được hưởng lương cơ bản, phụ cấp theo thỏa thuận và tham gia đầy đủ BHXH, BHYT, BHTN theo quy định của Bộ luật Lao động.',
    },
    {
      id: 'clause-3',
      title: 'Điều 3. Thời giờ làm việc và nghỉ ngơi',
      content:
        'Thời gian làm việc tiêu chuẩn 08 giờ/ngày, 40 giờ/tuần (từ Thứ 2 đến Thứ 6). Chế độ nghỉ phép năm và nghỉ lễ thực hiện theo pháp luật lao động hiện hành.',
    },
    {
      id: 'clause-4',
      title: 'Điều 4. Bảo mật thông tin (NDA) & Sở hữu trí tuệ',
      content:
        'Người lao động cam kết bảo mật tuyệt đối dữ liệu khách hàng, mã nguồn, tài liệu nội bộ và thông tin nhân sự trong suốt thời gian làm việc và 24 tháng sau khi chấm dứt hợp đồng.',
    },
    {
      id: 'clause-5',
      title: 'Điều 5. Gia hạn, tái ký và chấm dứt hợp đồng',
      content:
        'Hệ thống sẽ thông báo mốc 45, 30 và 3 ngày trước khi hết hạn để hai bên phối hợp đánh giá tái ký hoặc thực hiện thủ tục chấm dứt đúng thời hạn báo trước.',
    },
  ];
}

export function parseClausesJson(raw: string): ContractClause[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return parsed.filter(
        (item): item is ContractClause =>
          typeof item?.id === 'string' &&
          typeof item?.title === 'string' &&
          typeof item?.content === 'string',
      );
    }
  } catch {
    // Fallback to empty array
  }
  return [];
}

export function diffContractTerms(
  oldContract: {
    title: string;
    contractType: ContractType;
    position: string;
    departmentName: string;
    workLocation: string;
    baseSalary: number;
    allowance: number;
    startDate: Date;
    endDate: Date | null;
    clausesJson: string;
  },
  newContract: {
    title: string;
    contractType: ContractType;
    position: string;
    departmentName: string;
    workLocation: string;
    baseSalary: number;
    allowance: number;
    startDate: Date;
    endDate: Date | null;
    clausesJson: string;
  },
): ContractDiffItem[] {
  const diffs: ContractDiffItem[] = [];

  if (oldContract.contractType !== newContract.contractType) {
    diffs.push({
      field: 'contractType',
      label: 'Loại hợp đồng',
      oldValue: getContractTypeLabel(oldContract.contractType),
      newValue: getContractTypeLabel(newContract.contractType),
      impact: 'positive',
    });
  }

  if (oldContract.position !== newContract.position) {
    diffs.push({
      field: 'position',
      label: 'Chức danh',
      oldValue: oldContract.position,
      newValue: newContract.position,
      impact: 'positive',
    });
  }

  if (oldContract.baseSalary !== newContract.baseSalary) {
    diffs.push({
      field: 'baseSalary',
      label: 'Lương cơ bản',
      oldValue: formatCurrencyVnd(oldContract.baseSalary),
      newValue: formatCurrencyVnd(newContract.baseSalary),
      impact: newContract.baseSalary >= oldContract.baseSalary ? 'positive' : 'warning',
    });
  }

  if (oldContract.allowance !== newContract.allowance) {
    diffs.push({
      field: 'allowance',
      label: 'Phụ cấp',
      oldValue: formatCurrencyVnd(oldContract.allowance),
      newValue: formatCurrencyVnd(newContract.allowance),
      impact: newContract.allowance >= oldContract.allowance ? 'positive' : 'warning',
    });
  }

  if (oldContract.workLocation !== newContract.workLocation) {
    diffs.push({
      field: 'workLocation',
      label: 'Địa điểm làm việc',
      oldValue: oldContract.workLocation,
      newValue: newContract.workLocation,
      impact: 'neutral',
    });
  }

  const oldEnd = oldContract.endDate ? oldContract.endDate.toISOString().slice(0, 10) : 'Không thời hạn';
  const newEnd = newContract.endDate ? newContract.endDate.toISOString().slice(0, 10) : 'Không thời hạn';
  if (oldEnd !== newEnd) {
    diffs.push({
      field: 'endDate',
      label: 'Ngày kết thúc mới',
      oldValue: oldEnd,
      newValue: newEnd,
      impact: 'neutral',
    });
  }

  const oldClauses = parseClausesJson(oldContract.clausesJson);
  const newClauses = parseClausesJson(newContract.clausesJson);
  if (JSON.stringify(oldClauses) !== JSON.stringify(newClauses)) {
    diffs.push({
      field: 'clauses',
      label: 'Điều khoản hợp đồng',
      oldValue: `${oldClauses.length} điều khoản`,
      newValue: `${newClauses.length} điều khoản (đã cập nhật nội dung)`,
      impact: 'neutral',
    });
  }

  return diffs;
}
