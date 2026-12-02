'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  FileCheck2,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { Role } from '@prisma/client';
import { ContractStatusBadge, RoleBadge } from '@/shared/components/RoleBadge';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface SignatureLedgerItem {
  id: string;
  signerRole: Role;
  signerName: string;
  signatureImage: string;
  documentHash: string;
  verificationCode: string;
  ipAddress: string;
  userAgent: string;
  signedAt: string;
  contract: {
    id: string;
    contractCode: string;
    version: number;
    title: string;
    status: string;
    departmentName: string;
    employee: {
      id: string;
      employeeCode: string;
      fullName: string;
    };
  };
}

export function SignaturesView({ records }: { records: SignatureLedgerItem[] }) {
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState<'ALL' | 'DIRECTOR' | 'EMPLOYEE'>('ALL');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [verifyResults, setVerifyResults] = useState<
    Record<string, { valid: boolean; recomputedHash: string }>
  >({});

  const filtered = records.filter((r) => {
    if (roleFilter !== 'ALL' && r.signerRole !== roleFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.contract.contractCode.toLowerCase().includes(q) ||
      r.contract.employee.fullName.toLowerCase().includes(q) ||
      r.signerName.toLowerCase().includes(q) ||
      r.verificationCode.toLowerCase().includes(q)
    );
  });

  async function handleVerify(sigId: string) {
    setVerifyingId(sigId);
    try {
      const res = await fetch(`/api/signatures/${sigId}/verify`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setVerifyResults((prev) => ({
          ...prev,
          [sigId]: { valid: data.valid, recomputedHash: data.recomputedHash },
        }));
      }
    } finally {
      setVerifyingId(null);
    }
  }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
          Quản lý Lịch sử Ký số (Mọi Phiên bản Hợp đồng)
        </h1>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">
          Lưu trữ toàn vẹn chứng từ ký qua tất cả các phiên bản hợp đồng (v1, v2, v3...) — hợp đồng cũ sau tái ký vẫn được bảo toàn để đối chiếu và xác minh SHA-256.
        </p>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 max-w-md">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm mã HĐ, nhân viên, người ký, mã xác thực SC-..."
            className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] pl-9 pr-3 text-sm outline-none focus:border-blue-500"
          />
        </div>

        <div className="flex flex-wrap gap-2">
          {[
            { id: 'ALL', label: `Tất cả (${records.length})` },
            {
              id: 'DIRECTOR',
              label: `Giám đốc ký (${records.filter((r) => r.signerRole === 'DIRECTOR').length})`,
            },
            {
              id: 'EMPLOYEE',
              label: `Nhân viên ký (${records.filter((r) => r.signerRole === 'EMPLOYEE').length})`,
            },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setRoleFilter(t.id as 'ALL' | 'DIRECTOR' | 'EMPLOYEE');
                setPage(1);
              }}
              className={`min-h-[38px] cursor-pointer rounded-xl border px-3 text-xs font-semibold transition ${
                roleFilter === t.id
                  ? 'border-blue-600 bg-blue-900 text-white dark:bg-blue-600'
                  : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
          Chưa có bản ghi ký số nào phù hợp bộ lọc.
        </div>
      ) : (
        (() => {
          const paged = paginateItems(filtered, page, pageSize);
          return (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
                {paged.items.map((sig) => {
            const verify = verifyResults[sig.id];
            return (
              <div
                key={sig.id}
                data-testid={`signature-card-${sig.contract.contractCode}-v${sig.contract.version}`}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                      {sig.contract.contractCode} · v{sig.contract.version}
                    </span>
                    <ContractStatusBadge status={sig.contract.status} />
                  </div>
                  <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2.5 py-0.5 font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                    <FileCheck2 className="h-3 w-3" />
                    {sig.verificationCode}
                  </span>
                </div>

                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-bold">{sig.contract.title}</p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Nhân sự: <strong>{sig.contract.employee.fullName}</strong> (
                      {sig.contract.employee.employeeCode})
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 rounded-xl bg-[var(--bg-page)] p-3 sm:grid-cols-12 items-center">
                  <div className="sm:col-span-5">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src={sig.signatureImage}
                      alt={`Chữ ký ${sig.signerName}`}
                      className="h-16 w-full rounded-lg border border-slate-200 bg-white object-contain p-1"
                    />
                  </div>
                  <div className="sm:col-span-7 space-y-1 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <RoleBadge role={sig.signerRole} />
                      <span className="font-semibold">{sig.signerName}</span>
                    </div>
                    <p className="text-[11px] text-[var(--text-secondary)]">
                      Thời gian: {sig.signedAt.replace('T', ' ').slice(0, 19)} UTC
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)]">IP: {sig.ipAddress}</p>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--border-color)]/70 bg-[var(--bg-page)] p-2.5">
                  <p className="font-mono text-[11px] text-[var(--text-secondary)] break-all">
                    SHA-256: {sig.documentHash}
                  </p>
                  {verify && (
                    <div
                      className={`mt-1.5 flex items-center gap-1.5 text-xs font-semibold ${
                        verify.valid
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-rose-600 dark:text-rose-400'
                      }`}
                    >
                      {verify.valid ? (
                        <>
                          <CheckCircle2 className="h-4 w-4" />
                          Xác minh thành công: Bản snapshot khớp 100% SHA-256!
                        </>
                      ) : (
                        <>
                          <ShieldAlert className="h-4 w-4" />
                          Cảnh báo: Hash không khớp snapshot!
                        </>
                      )}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <div className="flex flex-wrap gap-2">
                    <Link
                      href={`/contracts/${sig.contract.id}`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-color)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Mở HĐ v{sig.contract.version}
                    </Link>
                    <a
                      href={`/api/contracts/${sig.contract.id}/export?format=pdf`}
                      download={`${sig.contract.contractCode}-v${sig.contract.version}.pdf`}
                      className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[var(--border-color)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                    >
                      <Download className="h-3.5 w-3.5" />
                      PDF v{sig.contract.version}
                    </a>
                  </div>

                  <button
                    type="button"
                    disabled={verifyingId === sig.id}
                    onClick={() => handleVerify(sig.id)}
                    data-testid={`verify-sig-${sig.id}`}
                    className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                  >
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {verifyingId === sig.id ? 'Đang kiểm tra...' : 'Xác minh SHA-256'}
                  </button>
                </div>
              </div>
            );
          })}
              </div>
              <PaginationBar
                totalItems={filtered.length}
                currentPage={paged.safePage}
                pageSize={pageSize}
                onPageChange={setPage}
                onPageSizeChange={setPageSize}
                itemLabel="chứng từ ký"
              />
            </div>
          );
        })()
      )}
    </div>
  );
}
