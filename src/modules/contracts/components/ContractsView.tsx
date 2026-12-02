'use client';

import { useState } from 'react';
import Link from 'next/link';
import { Clock, FilePlus2, FileSignature, Search, ShieldCheck } from 'lucide-react';
import type { ContractType } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import { getContractCategory, getContractTypeLabel } from '@/modules/contracts/contract.domain';
import { ContractStatusBadge } from '@/shared/components/RoleBadge';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface ContractListItem {
  id: string;
  contractCode: string;
  version: number;
  title: string;
  contractType: string;
  status: string;
  position: string;
  departmentName: string;
  baseSalary: number;
  allowance: number;
  startDate: string;
  endDate: string | null;
  daysUntilExpiry: number | null;
  milestoneBucket: 3 | 30 | 45 | null;
  sha256Hash: string | null;
  employee: {
    id: string;
    fullName: string;
    employeeCode: string;
  };
  renewalReview: {
    deptHeadDecision: string;
    employeeResponse: string;
    hrStatus: string;
  } | null;
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function ContractsView({
  actor,
  contracts,
}: {
  actor: SessionActor;
  contracts: ContractListItem[];
}) {
  const [filter, setFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'ALL' | 'PROBATION' | 'LABOR' | 'SALARY_INCREASE'>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = contracts.filter((c) => {
    if (filter === 'M3' && c.milestoneBucket !== 3) return false;
    if (filter === 'M30' && c.milestoneBucket !== 30) return false;
    if (filter === 'M45' && c.milestoneBucket !== 45) return false;
    if (filter === 'PENDING_DIRECTOR' && c.status !== 'PENDING_DIRECTOR') return false;
    if (filter === 'ACTIVE' && c.status !== 'ACTIVE' && c.status !== 'EXPIRING_SOON') return false;
    if (filter === 'RENEWED' && c.status !== 'RENEWED') return false;

    const category = getContractCategory(c.contractType as ContractType);
    if (typeFilter !== 'ALL' && category !== typeFilter) return false;

    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      c.contractCode.toLowerCase().includes(q) ||
      c.title.toLowerCase().includes(q) ||
      c.employee.fullName.toLowerCase().includes(q) ||
      c.departmentName.toLowerCase().includes(q)
    );
  });

  const tabs = [
    { id: 'ALL', label: `Tất cả (${contracts.length})` },
    { id: 'M3', label: `Mốc 3 ngày (${contracts.filter((c) => c.milestoneBucket === 3).length})` },
    { id: 'M30', label: `Mốc 30 ngày (${contracts.filter((c) => c.milestoneBucket === 30).length})` },
    { id: 'M45', label: `Mốc 45 ngày (${contracts.filter((c) => c.milestoneBucket === 45).length})` },
    {
      id: 'PENDING_DIRECTOR',
      label: `Chờ Giám đốc ký (${contracts.filter((c) => c.status === 'PENDING_DIRECTOR').length})`,
    },
    {
      id: 'ACTIVE',
      label: `Hiệu lực (${contracts.filter((c) => c.status === 'ACTIVE' || c.status === 'EXPIRING_SOON').length})`,
    },
    {
      id: 'RENEWED',
      label: `Bản cũ đã tái ký (${contracts.filter((c) => c.status === 'RENEWED').length})`,
    },
  ];

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Quản lý Hợp đồng & Gia hạn (3 / 30 / 45 ngày)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Theo dõi mọi phiên bản hợp đồng (kể cả bản cũ đã tái ký), đánh giá gia hạn và ký số SHA-256.
          </p>
        </div>

        {actor.role === 'HR' && (
          <Link
            href="/contracts/new"
            className="inline-flex min-h-[42px] items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            <FilePlus2 className="h-4 w-4" />
            Tạo hợp đồng mới
          </Link>
        )}
      </div>

      <div className="flex flex-wrap gap-2">
        {tabs.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setFilter(t.id);
              setPage(1);
            }}
            className={`min-h-[38px] cursor-pointer rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              filter === t.id
                ? 'border-blue-600 bg-blue-900 text-white dark:bg-blue-600'
                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-semibold text-[var(--text-secondary)]">Loại HĐ:</span>
        {[
          { id: 'ALL', label: 'Tất cả loại' },
          { id: 'PROBATION', label: 'Hợp đồng Thử việc' },
          { id: 'LABOR', label: 'Hợp đồng Lao động' },
          { id: 'SALARY_INCREASE', label: 'Hợp đồng Tăng lương' },
        ].map((tf) => (
          <button
            key={tf.id}
            type="button"
            onClick={() => {
              setTypeFilter(tf.id as 'ALL' | 'PROBATION' | 'LABOR' | 'SALARY_INCREASE');
              setPage(1);
            }}
            className={`min-h-[34px] cursor-pointer rounded-xl border px-3 text-xs font-semibold transition ${
              typeFilter === tf.id
                ? 'border-indigo-600 bg-indigo-600 text-white'
                : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
            }`}
          >
            {tf.label}
          </button>
        ))}
      </div>

      <div className="relative max-w-md">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Tìm theo mã hợp đồng, nhân viên, phòng ban..."
          className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] pl-9 pr-3 text-sm outline-none focus:border-blue-500"
        />
      </div>

      {(() => {
        const paged = paginateItems(filtered, page, pageSize);
        return (
          <>
            <div className="hidden overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] md:block">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-[var(--border-color)] bg-[var(--bg-muted)]/60 text-xs uppercase text-[var(--text-secondary)]">
                  <tr>
                    <th className="px-4 py-3">Mã HĐ / Phiên bản</th>
                    <th className="px-4 py-3">Nhân viên & Vị trí</th>
                    <th className="px-4 py-3">Thu nhập</th>
                    <th className="px-4 py-3">Thời hạn / Mốc nhắc</th>
                    <th className="px-4 py-3">Trạng thái</th>
                    <th className="px-4 py-3 text-right">Chi tiết</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border-color)]">
                  {paged.items.map((c) => (
              <tr key={c.id} className="hover:bg-[var(--bg-muted)]/30">
                <td className="px-4 py-3">
                  <Link href={`/contracts/${c.id}`} className="group block">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 group-hover:underline dark:text-blue-400">
                        {c.contractCode}
                      </span>
                      <span className="rounded bg-[var(--bg-muted)] px-1.5 py-0.5 text-[11px] font-semibold">
                        v{c.version}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-1 text-xs text-[var(--text-secondary)]">{c.title}</p>
                    <p className="mt-0.5 text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                      {getContractTypeLabel(c.contractType as ContractType)}
                    </p>
                  </Link>
                </td>
                <td className="px-4 py-3">
                  <p className="font-semibold">{c.employee.fullName}</p>
                  <p className="text-xs text-[var(--text-secondary)]">
                    {c.position} · {c.departmentName}
                  </p>
                </td>
                <td className="px-4 py-3 text-xs">
                  <p className="font-semibold">{formatVnd(c.baseSalary)}</p>
                  <p className="text-[var(--text-secondary)]">Phụ cấp: {formatVnd(c.allowance)}</p>
                </td>
                <td className="px-4 py-3 text-xs">
                  <p>
                    {c.startDate.slice(0, 10)} → {c.endDate ? c.endDate.slice(0, 10) : 'Không thời hạn'}
                  </p>
                  {c.milestoneBucket && (
                    <span
                      className={`mt-1 inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                        c.milestoneBucket === 3
                          ? 'bg-rose-600 text-white'
                          : c.milestoneBucket === 30
                            ? 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                            : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                      }`}
                    >
                      <Clock className="h-3 w-3" /> Còn {c.daysUntilExpiry} ngày (Mốc {c.milestoneBucket}d)
                    </span>
                  )}
                </td>
                <td className="px-4 py-3">
                  <ContractStatusBadge status={c.status} />
                  {c.sha256Hash && (
                    <p className="mt-1 inline-flex items-center gap-1 font-mono text-[10px] text-emerald-600 dark:text-emerald-400">
                      <ShieldCheck className="h-3 w-3" /> {c.sha256Hash.slice(0, 10)}...
                    </p>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <Link
                    href={`/contracts/${c.id}`}
                    className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                  >
                    <FileSignature className="h-3.5 w-3.5" />
                    Mở hợp đồng
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="space-y-3 md:hidden">
        {paged.items.map((c) => (
          <Link
            key={c.id}
            href={`/contracts/${c.id}`}
            className="block rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                {c.contractCode} · v{c.version}
              </span>
              <ContractStatusBadge status={c.status} />
            </div>
            <p className="text-sm font-bold">{c.title}</p>
            <p className="text-xs text-[var(--text-secondary)]">
              {c.employee.fullName} · {c.departmentName}
            </p>
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
              <span className="font-semibold">{formatVnd(c.baseSalary)}</span>
              {c.milestoneBucket ? (
                <span className="rounded-full bg-rose-500/15 px-2 py-0.5 font-bold text-rose-600 dark:text-rose-400">
                  Còn {c.daysUntilExpiry} ngày
                </span>
              ) : (
                <span className="text-[var(--text-secondary)]">
                  {c.endDate ? `Hết hạn ${c.endDate.slice(0, 10)}` : 'Không thời hạn'}
                </span>
              )}
            </div>
          </Link>
        ))}
      </div>

      <PaginationBar
        totalItems={filtered.length}
        currentPage={paged.safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        itemLabel="hợp đồng"
      />
          </>
        );
      })()}
    </div>
  );
}
