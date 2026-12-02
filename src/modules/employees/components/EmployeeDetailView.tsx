'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Building2,
  CreditCard,
  FilePlus2,
  FileSignature,
  Lock,
  Mail,
  Phone,
  ShieldCheck,
  TrendingUp,
  UserCheck,
} from 'lucide-react';
import type { ContractType, Role } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import { getContractTypeLabel } from '@/modules/contracts/contract.domain';
import { ContractStatusBadge, RoleBadge } from '@/shared/components/RoleBadge';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface EmployeeContractItem {
  id: string;
  contractCode: string;
  version: number;
  title: string;
  contractType: ContractType;
  status: string;
  position: string;
  baseSalary: number;
  allowance: number;
  startDate: string;
  endDate: string | null;
  sha256Hash: string | null;
  signatures: Array<{
    id: string;
    signerName: string;
    signerRole: Role;
    verificationCode: string;
    signedAt: string;
  }>;
}

export interface EmployeeDetailData {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  departmentName: string;
  position: string;
  employmentType: string;
  onboardingStatus: string;
  piiRestricted: boolean;
  nationalId: string | null;
  taxCode: string | null;
  bankName: string | null;
  bankAccount: string | null;
  address: string | null;
  dateOfBirth: string | null;
  emergencyContactName: string | null;
  emergencyContactPhone: string | null;
  contracts: EmployeeContractItem[];
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function EmployeeDetailView({
  actor,
  employee,
}: {
  actor: SessionActor;
  employee: EmployeeDetailData;
}) {
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const pagedContracts = paginateItems(employee.contracts, page, pageSize);
  const totalSignatures = employee.contracts.reduce(
    (sum, c) => sum + c.signatures.length,
    0,
  );
  const activeCount = employee.contracts.filter(
    (c) => c.status === 'ACTIVE' || c.status === 'EXPIRING_SOON',
  ).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/employees"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Danh sách Nhân sự
          </Link>
          <span className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
            {employee.employeeCode}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(actor.role === 'HR' || actor.role === 'DEPT_HEAD') && (
            <Link
              href="/salary-requests"
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
            >
              <TrendingUp className="h-4 w-4 text-emerald-600" />
              Đề xuất nâng lương
            </Link>
          )}
          {actor.role === 'HR' && (
            <Link
              href={`/contracts/new?employeeId=${employee.id}`}
              className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
            >
              <FilePlus2 className="h-4 w-4" />
              Tạo hợp đồng mới
            </Link>
          )}
        </div>
      </div>

      {/* Employee Header & PII Profile Card */}
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
        <div className="flex flex-col gap-3 border-b border-[var(--border-color)] pb-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <UserCheck className="h-5 w-5 text-blue-600" />
              <h1 className="text-xl font-bold">{employee.fullName}</h1>
            </div>
            <p className="mt-1 text-xs text-[var(--text-secondary)]">
              {employee.position} · {employee.departmentName} · Trạng thái hồ sơ:{' '}
              <strong>{employee.onboardingStatus}</strong>
            </p>
          </div>

          <div className="flex flex-wrap gap-3 text-xs">
            <div className="rounded-xl bg-[var(--bg-page)] px-3 py-2">
              <span className="text-[var(--text-secondary)]">Tổng Hợp đồng</span>
              <p className="font-bold text-base">{employee.contracts.length}</p>
            </div>
            <div className="rounded-xl bg-[var(--bg-page)] px-3 py-2">
              <span className="text-[var(--text-secondary)]">Đang hiệu lực</span>
              <p className="font-bold text-base text-emerald-600 dark:text-emerald-400">
                {activeCount}
              </p>
            </div>
            <div className="rounded-xl bg-[var(--bg-page)] px-3 py-2">
              <span className="text-[var(--text-secondary)]">Tổng lượt Ký số</span>
              <p className="font-bold text-base text-blue-700 dark:text-blue-400">
                {totalSignatures}
              </p>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 text-xs">
          <div className="rounded-xl bg-[var(--bg-page)] p-3 space-y-1">
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Mail className="h-3.5 w-3.5" /> Liên hệ công việc
            </span>
            <p className="font-semibold">{employee.email}</p>
            <p className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Phone className="h-3 w-3" /> {employee.phone}
            </p>
          </div>

          <div className="rounded-xl bg-[var(--bg-page)] p-3 space-y-1">
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <Building2 className="h-3.5 w-3.5" /> Định danh & Thuế{' '}
              {employee.piiRestricted && <Lock className="h-3 w-3 text-amber-500" />}
            </span>
            <p className="font-semibold">CCCD: {employee.nationalId ?? 'Chưa cập nhật'}</p>
            <p className="text-[var(--text-secondary)]">
              Mã số thuế: {employee.taxCode ?? 'Chưa cập nhật'}
            </p>
          </div>

          <div className="rounded-xl bg-[var(--bg-page)] p-3 space-y-1">
            <span className="inline-flex items-center gap-1 text-[var(--text-secondary)]">
              <CreditCard className="h-3.5 w-3.5" /> Tài khoản lương & Địa chỉ
            </span>
            <p className="font-semibold">
              {employee.bankName ?? '—'} · {employee.bankAccount ?? '—'}
            </p>
            <p className="truncate text-[var(--text-secondary)]">
              {employee.address ?? 'Đã ẩn hoặc chưa cập nhật'}
            </p>
          </div>
        </div>
      </div>

      {/* Employee's Contracts List */}
      <div className="space-y-3" data-testid="employee-contracts-section">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FileSignature className="h-5 w-5 text-blue-600" />
            <h2 className="text-base font-bold">
              Hợp đồng & Phụ lục của {employee.fullName} ({employee.contracts.length})
            </h2>
          </div>
          <p className="text-xs text-[var(--text-secondary)]">
            Bấm vào từng hợp đồng để xem nội dung & lịch sử ký số SHA-256 chi tiết
          </p>
        </div>

        {pagedContracts.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
            Nhân sự này chưa có hợp đồng nào.
          </div>
        ) : (
          <div className="space-y-3">
            {pagedContracts.items.map((c) => (
              <div
                key={c.id}
                data-testid={`employee-contract-card-${c.contractCode}-v${c.version}`}
                className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-3 transition hover:border-blue-500/40"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                        {c.contractCode} · v{c.version}
                      </span>
                      <ContractStatusBadge status={c.status} />
                      <span className="rounded-full bg-[var(--bg-muted)] px-2.5 py-0.5 text-[11px] font-medium">
                        {getContractTypeLabel(c.contractType)}
                      </span>
                    </div>
                    <h3 className="text-base font-bold">{c.title}</h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {c.position} · Hiệu lực: {c.startDate.slice(0, 10)} →{' '}
                      {c.endDate ? c.endDate.slice(0, 10) : 'Không xác định thời hạn'}
                    </p>
                  </div>

                  <div className="flex flex-col items-start gap-2 sm:items-end">
                    <div className="text-xs sm:text-right">
                      <p className="font-bold text-blue-700 dark:text-blue-400">
                        {formatVnd(c.baseSalary)}
                      </p>
                      <p className="text-[var(--text-secondary)]">
                        Phụ cấp: {formatVnd(c.allowance)}
                      </p>
                    </div>
                    <Link
                      href={`/contracts/${c.id}`}
                      data-testid={`open-contract-history-${c.contractCode}-v${c.version}`}
                      className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl bg-blue-900 px-3.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                    >
                      <ShieldCheck className="h-3.5 w-3.5" />
                      Xem Hợp đồng & Lịch sử ký ({c.signatures.length})
                    </Link>
                  </div>
                </div>

                {/* Inline summary of signatures on this contract */}
                <div className="flex flex-wrap items-center gap-2 border-t border-[var(--border-color)] pt-2.5 text-xs">
                  <span className="font-semibold text-[var(--text-secondary)]">
                    Chữ ký trên bản này:
                  </span>
                  {c.signatures.length === 0 ? (
                    <span className="text-[var(--text-secondary)]">Chưa có chữ ký số</span>
                  ) : (
                    c.signatures.map((sig) => (
                      <span
                        key={sig.id}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/30 bg-emerald-500/5 px-2.5 py-1 text-[11px]"
                      >
                        <RoleBadge role={sig.signerRole} />
                        <span className="font-medium">{sig.signerName}</span>
                        <span className="font-mono text-[var(--text-secondary)]">
                          ({sig.verificationCode})
                        </span>
                      </span>
                    ))
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <PaginationBar
          totalItems={employee.contracts.length}
          currentPage={pagedContracts.safePage}
          pageSize={pageSize}
          onPageChange={setPage}
          onPageSizeChange={(size) => {
            setPageSize(size);
            setPage(1);
          }}
          itemLabel="hợp đồng"
        />
      </div>
    </div>
  );
}
