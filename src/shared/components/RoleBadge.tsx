'use client';

import type { Role } from '@prisma/client';

export const ROLE_UI: Record<
  Role,
  {
    label: string;
    shortLabel: string;
    description: string;
    dotBg: string;
    pillClass: string;
  }
> = {
  HR: {
    label: 'Nhân sự (HR)',
    shortLabel: 'HR',
    description: 'Tạo hợp đồng, xác nhận tái ký và theo dõi mốc nhắc 3/30/45 ngày.',
    dotBg: 'bg-blue-500',
    pillClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30',
  },
  DEPT_HEAD: {
    label: 'Trưởng bộ phận',
    shortLabel: 'Trưởng BP',
    description: 'Đánh giá tái ký hoặc đề xuất chấm dứt HĐLĐ trước khi hết hạn.',
    dotBg: 'bg-amber-500',
    pillClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
  },
  DIRECTOR: {
    label: 'Giám đốc',
    shortLabel: 'Giám đốc',
    description: 'Phê duyệt cuối cùng và thực hiện Ký số điện tử lên hợp đồng.',
    dotBg: 'bg-emerald-500',
    pillClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  },
  EMPLOYEE: {
    label: 'Nhân viên',
    shortLabel: 'Nhân viên',
    description: 'Khai báo hồ sơ và phản hồi gia hạn hợp đồng sắp hết hạn.',
    dotBg: 'bg-teal-500',
    pillClass: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
  },
};

export function RoleBadge({ role }: { role: Role }) {
  const meta = ROLE_UI[role];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-medium ${meta.pillClass}`}
    >
      <span className={`h-2 w-2 rounded-full ${meta.dotBg}`} />
      {meta.label}
    </span>
  );
}

export function ContractStatusBadge({ status }: { status: string }) {
  const styles: Record<string, { label: string; cls: string }> = {
    DRAFT: {
      label: 'Bản nháp',
      cls: 'bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-400/30',
    },
    PENDING_DIRECTOR: {
      label: 'Chờ Giám đốc ký',
      cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
    },
    PENDING_EMPLOYEE: {
      label: 'Chờ NV xác nhận',
      cls: 'bg-cyan-500/15 text-cyan-700 dark:text-cyan-300 border-cyan-500/30',
    },
    ACTIVE: {
      label: 'Đang hiệu lực',
      cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
    },
    EXPIRING_SOON: {
      label: 'Sắp hết hạn',
      cls: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
    },
    RENEWED: {
      label: 'Đã tái ký (Lưu trữ)',
      cls: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border-indigo-500/30',
    },
    REJECTED: {
      label: 'Bị từ chối',
      cls: 'bg-red-500/15 text-red-700 dark:text-red-300 border-red-500/30',
    },
    TERMINATED: {
      label: 'Đã chấm dứt',
      cls: 'bg-zinc-500/15 text-zinc-700 dark:text-zinc-300 border-zinc-500/30',
    },
  };
  const item = styles[status] ?? {
    label: status,
    cls: 'bg-slate-500/15 text-slate-600 border-slate-500/30',
  };
  return (
    <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${item.cls}`}>
      {item.label}
    </span>
  );
}
