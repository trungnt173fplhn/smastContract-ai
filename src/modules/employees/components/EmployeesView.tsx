'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircle2, Download, FilePlus2, Lock, ScanLine, Search, Sparkles, UserPlus, Users } from 'lucide-react';
import type { SessionActor } from '@/core/security/rbac';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface EmployeeRow {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  phone: string;
  departmentId: string;
  departmentName: string;
  position: string;
  employmentType: string;
  onboardingStatus: string;
  nationalId: string | null;
  taxCode: string | null;
  bankName: string | null;
  bankAccount: string | null;
  address: string | null;
  piiRestricted: boolean;
  latestContract: {
    id: string;
    contractCode: string;
    status: string;
    version: number;
  } | null;
}

interface DepartmentOption {
  id: string;
  name: string;
}

const ONBOARDING_BADGE: Record<string, { label: string; cls: string }> = {
  PENDING_PROFILE: {
    label: 'Chờ khai báo',
    cls: 'bg-slate-500/15 text-slate-600 dark:text-slate-300',
  },
  SUBMITTED_FOR_CONTRACT: {
    label: 'Đã gửi HR tạo HĐ',
    cls: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  CONTRACT_CREATED: {
    label: 'Đã tạo hợp đồng',
    cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  ACTIVE: {
    label: 'Đang làm việc',
    cls: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  OFFBOARDED: {
    label: 'Đã nghỉ việc',
    cls: 'bg-zinc-500/15 text-zinc-600 dark:text-zinc-300',
  },
};

export function EmployeesView({
  actor,
  employees,
  departments,
  defaultTab = 'directory',
}: {
  actor: SessionActor;
  employees: EmployeeRow[];
  departments: DepartmentOption[];
  defaultTab?: 'directory' | 'onboarding';
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'directory' | 'onboarding'>(defaultTab);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [submitting, setSubmitting] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [ocrLoading, setOcrLoading] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);
  const [ocrNotice, setOcrNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const [form, setForm] = useState({
    fullName: '',
    email: '',
    phone: '',
    departmentId: departments[0]?.id ?? '',
    position: '',
    employmentType: 'PROBATION',
    nationalId: '',
    taxCode: '',
    bankName: 'Vietcombank',
    bankAccount: '',
    address: '',
    dateOfBirth: '1997-01-15',
    emergencyContactName: '',
    emergencyContactPhone: '',
  });

  const canCreateProfile = actor.role === 'HR' || actor.role === 'EMPLOYEE';

  const filtered = employees.filter((e) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      e.fullName.toLowerCase().includes(q) ||
      e.employeeCode.toLowerCase().includes(q) ||
      e.position.toLowerCase().includes(q) ||
      e.departmentName.toLowerCase().includes(q)
    );
  });

  const pagedEmployees = paginateItems(filtered, page, pageSize);

  async function handleSubmitOnboarding(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/employees', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, submitForContract: true }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể gửi hồ sơ');
        return;
      }

      setSuccessMsg(
        `Đã lưu hồ sơ nhân sự mới ${data.employee.fullName} (${data.employee.employeeCode}) và tự động gửi thông báo về cho HR tạo hợp đồng!`,
      );
      setStep(1);
      setTab('directory');
      router.refresh();
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Quản lý Nhân sự & Khai báo Hồ sơ
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Nhân sự mới khai báo hồ sơ sẽ tự động báo về HR để lập hợp đồng. PII được bảo vệ theo RBAC.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(actor.role === 'HR' || actor.role === 'DIRECTOR') && (
            <a
              href="/api/employees/export"
              download="smart-contract-ai-nhan-su-hop-dong.xlsx"
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 py-2 text-xs font-semibold hover:bg-[var(--bg-muted)]"
            >
              <Download className="h-4 w-4" />
              Xuất Excel (.xlsx)
            </a>
          )}
          {canCreateProfile && (
            <button
              type="button"
              onClick={() => setTab(tab === 'directory' ? 'onboarding' : 'directory')}
              className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-blue-900 px-4 py-2 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
            >
              {tab === 'directory' ? (
                <>
                  <UserPlus className="h-4 w-4" />
                  Khai báo Nhân sự mới
                </>
              ) : (
                <>
                  <Users className="h-4 w-4" />
                  Quay lại Danh bạ
                </>
              )}
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2 border-b border-[var(--border-color)] pb-2">
        <button
          type="button"
          onClick={() => setTab('directory')}
          className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'directory'
              ? 'bg-blue-900 text-white dark:bg-blue-600'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
          }`}
        >
          Danh bạ nhân sự ({employees.length})
        </button>
        {canCreateProfile && (
          <button
            type="button"
            onClick={() => setTab('onboarding')}
            data-testid="tab-onboarding"
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
              tab === 'onboarding'
                ? 'bg-blue-900 text-white dark:bg-blue-600'
                : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
            }`}
          >
            Khai báo hồ sơ mới (Báo HR tạo HĐ)
          </button>
        )}
      </div>

      {successMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 text-sm text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-5 w-5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {tab === 'directory' ? (
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="relative flex-1 max-w-md">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
              <input
                type="text"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Tìm theo tên, mã NV, phòng ban, chức danh..."
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] pl-9 pr-3 text-sm outline-none focus:border-blue-500"
              />
            </div>
            {actor.role === 'DEPT_HEAD' && (
              <div className="inline-flex items-center gap-1.5 rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs font-medium text-amber-700 dark:text-amber-300">
                <Lock className="h-3.5 w-3.5" />
                PII nhạy cảm (CCCD/Bank) được tự động che với vai trò Trưởng bộ phận
              </div>
            )}
          </div>

          <div className="hidden overflow-x-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] md:block">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[var(--border-color)] bg-[var(--bg-muted)]/60 text-xs uppercase text-[var(--text-secondary)]">
                <tr>
                  <th className="px-4 py-3">Nhân sự</th>
                  <th className="px-4 py-3">Phòng ban & Vị trí</th>
                  <th className="px-4 py-3">CCCD / Ngân hàng</th>
                  <th className="px-4 py-3">Trạng thái</th>
                  <th className="px-4 py-3 text-right">Thao tác</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border-color)]">
                {pagedEmployees.items.map((emp) => {
                  const badge = ONBOARDING_BADGE[emp.onboardingStatus] ?? {
                    label: emp.onboardingStatus,
                    cls: 'bg-slate-500/15 text-slate-600',
                  };
                  return (
                    <tr key={emp.id} className="hover:bg-[var(--bg-muted)]/30">
                      <td className="px-4 py-3">
                        <Link
                          href={`/employees/${emp.id}`}
                          data-testid={`employee-detail-link-${emp.employeeCode}`}
                          className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                        >
                          {emp.fullName}
                        </Link>
                        <p className="text-xs text-[var(--text-secondary)]">
                          {emp.employeeCode} · {emp.email}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <p className="font-medium">{emp.position}</p>
                        <p className="text-xs text-[var(--text-secondary)]">{emp.departmentName}</p>
                      </td>
                      <td className="px-4 py-3 text-xs">
                        <p>CCCD: {emp.nationalId ?? '—'}</p>
                        <p className="text-[var(--text-secondary)]">
                          {emp.bankName ?? '—'} · {emp.bankAccount ?? '—'}
                        </p>
                      </td>
                      <td className="px-4 py-3">
                        <span className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${badge.cls}`}>
                          {badge.label}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <div className="flex flex-wrap items-center justify-end gap-1.5">
                          <Link
                            href={`/employees/${emp.id}`}
                            className="inline-flex items-center gap-1 rounded-lg border border-blue-500/30 bg-blue-500/5 px-2.5 py-1.5 text-xs font-semibold text-blue-700 hover:bg-blue-500/15 dark:text-blue-400"
                          >
                            Hồ sơ & HĐ
                          </Link>
                          {emp.latestContract ? (
                            <Link
                              href={`/contracts/${emp.latestContract.id}`}
                              className="inline-flex items-center gap-1 rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                            >
                              {emp.latestContract.contractCode} (v{emp.latestContract.version})
                            </Link>
                          ) : actor.role === 'HR' ? (
                            <Link
                              href={`/contracts/new?employeeId=${emp.id}`}
                              className="inline-flex items-center gap-1 rounded-lg bg-blue-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              Tạo hợp đồng
                            </Link>
                          ) : (
                            <span className="text-xs text-[var(--text-secondary)]">Chờ HR tạo HĐ</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {pagedEmployees.items.map((emp) => {
              const badge = ONBOARDING_BADGE[emp.onboardingStatus] ?? {
                label: emp.onboardingStatus,
                cls: 'bg-slate-500/15 text-slate-600',
              };
              return (
                <div
                  key={emp.id}
                  className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-bold text-blue-600 dark:text-blue-400">
                        {emp.employeeCode}
                      </p>
                      <Link
                        href={`/employees/${emp.id}`}
                        className="text-base font-bold hover:underline"
                      >
                        {emp.fullName}
                      </Link>
                      <p className="text-xs text-[var(--text-secondary)]">
                        {emp.position} · {emp.departmentName}
                      </p>
                    </div>
                    <span className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${badge.cls}`}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="rounded-xl bg-[var(--bg-page)] p-2.5 text-xs text-[var(--text-secondary)]">
                    <p>CCCD: {emp.nationalId ?? '—'}</p>
                    <p>
                      Bank: {emp.bankName ?? '—'} · {emp.bankAccount ?? '—'}
                    </p>
                  </div>
                  <div className="space-y-2 pt-1">
                    <Link
                      href={`/employees/${emp.id}`}
                      className="flex min-h-[40px] w-full items-center justify-center rounded-xl border border-blue-500/30 bg-blue-500/5 text-xs font-semibold text-blue-700 dark:text-blue-400"
                    >
                      Xem hồ sơ & toàn bộ hợp đồng
                    </Link>
                    {emp.latestContract ? (
                      <Link
                        href={`/contracts/${emp.latestContract.id}`}
                        className="flex min-h-[42px] w-full items-center justify-center rounded-xl border border-[var(--border-color)] text-xs font-semibold"
                      >
                        Xem HĐ {emp.latestContract.contractCode} (v{emp.latestContract.version})
                      </Link>
                    ) : actor.role === 'HR' ? (
                      <Link
                        href={`/contracts/new?employeeId=${emp.id}`}
                        className="flex min-h-[42px] w-full items-center justify-center gap-1.5 rounded-xl bg-blue-900 text-xs font-semibold text-white dark:bg-blue-600"
                      >
                        <FilePlus2 className="h-4 w-4" />
                        Tạo hợp đồng cho nhân sự mới
                      </Link>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </div>

          <PaginationBar
            totalItems={filtered.length}
            currentPage={pagedEmployees.safePage}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(size) => {
              setPageSize(size);
              setPage(1);
            }}
            itemLabel="nhân sự"
          />
        </div>
      ) : (
        <form
          onSubmit={handleSubmitOnboarding}
          className="mx-auto max-w-2xl rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-xs space-y-5"
        >
          <div className="grid grid-cols-3 gap-2">
            {[
              { id: 1, label: '1. Thông tin công việc' },
              { id: 2, label: '2. CCCD & Ngân hàng' },
              { id: 3, label: '3. Khẩn cấp & Gửi HR' },
            ].map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setStep(s.id as 1 | 2 | 3)}
                className={`min-h-[40px] cursor-pointer rounded-xl border px-2 py-1.5 text-xs font-semibold transition ${
                  step === s.id
                    ? 'border-blue-600 bg-blue-600/10 text-blue-700 dark:text-blue-300'
                    : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          {errorMsg && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-300">
              {errorMsg}
            </div>
          )}

          <div className="rounded-xl border border-teal-300 bg-teal-50/70 p-3.5 space-y-2 dark:border-teal-500/40 dark:bg-teal-950/30">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ScanLine className="h-4 w-4 text-teal-700 dark:text-teal-300" />
                <span className="text-xs font-bold text-teal-950 dark:text-teal-100">
                  AI Vision OCR — Quét ảnh CCCD tự điền (Xử lý trong RAM, không lưu ảnh thô)
                </span>
              </div>
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex min-h-[32px] cursor-pointer items-center gap-1.5 rounded-lg bg-teal-700 px-3 text-[11px] font-semibold text-white hover:bg-teal-600">
                  <Sparkles className="h-3.5 w-3.5" />
                  {ocrLoading ? 'Đang đọc CCCD...' : 'Tải ảnh CCCD (JPG/PNG)'}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="hidden"
                    disabled={ocrLoading}
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setOcrLoading(true);
                      setOcrNotice(null);
                      try {
                        const fd = new FormData();
                        fd.append('file', file);
                        const res = await fetch('/api/employees/ocr-id', {
                          method: 'POST',
                          body: fd,
                        });
                        const data = await res.json();
                        if (res.ok && data.extracted) {
                          setForm((prev) => ({
                            ...prev,
                            fullName: data.extracted.fullName ?? prev.fullName,
                            nationalId: data.extracted.nationalId ?? prev.nationalId,
                            dateOfBirth: data.extracted.dateOfBirth ?? prev.dateOfBirth,
                            address: data.extracted.address ?? prev.address,
                          }));
                          setOcrNotice(
                            `Đã điền tự động từ CCCD (${data.provider === 'gemini-vision' ? 'Gemini Vision' : 'OCR'}) — vui lòng đối chiếu lại trước khi gửi.`,
                          );
                        }
                      } finally {
                        setOcrLoading(false);
                      }
                    }}
                  />
                </label>
                <button
                  type="button"
                  disabled={!hydrated || ocrLoading}
                  data-testid="ocr-sample-btn"
                  onClick={async () => {
                    setOcrLoading(true);
                    setOcrNotice(null);
                    try {
                      const res = await fetch('/api/employees/ocr-id', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          sampleText:
                            'Số CCCD: 079200008899\nHọ và tên: Lê Hoàng Phúc\nNgày sinh: 15/08/2000\nNơi thường trú: 120 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
                        }),
                      });
                      const data = await res.json();
                      if (res.ok && data.extracted) {
                        setForm((prev) => ({
                          ...prev,
                          fullName: data.extracted.fullName ?? prev.fullName,
                          nationalId: data.extracted.nationalId ?? prev.nationalId,
                          dateOfBirth: data.extracted.dateOfBirth ?? prev.dateOfBirth,
                          address: data.extracted.address ?? prev.address,
                        }));
                        setOcrNotice('Đã trích xuất mẫu CCCD demo vào Bước 1 & Bước 2.');
                      }
                    } finally {
                      setOcrLoading(false);
                    }
                  }}
                  className="inline-flex min-h-[32px] cursor-pointer items-center gap-1 rounded-lg border border-teal-400 bg-white px-2.5 text-[11px] font-semibold text-teal-900 hover:bg-teal-100 dark:border-teal-500/40 dark:bg-slate-900 dark:text-teal-200"
                >
                  Thử OCR mẫu
                </button>
              </div>
            </div>
            {ocrNotice && (
              <p className="text-[11px] font-medium text-teal-900 dark:text-teal-200">
                {ocrNotice}
              </p>
            )}
          </div>

          {step === 1 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Họ và tên *</label>
                <input
                  required
                  value={form.fullName}
                  onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                  placeholder="Ví dụ: Trần Minh Khoa"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Email công việc *</label>
                <input
                  type="email"
                  required
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  placeholder="minhkhoa@smartcontract.ai"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Số điện thoại *</label>
                <input
                  required
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  placeholder="0909 123 456"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Phòng ban *</label>
                <select
                  value={form.departmentId}
                  onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                >
                  {departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Chức danh *</label>
                <input
                  required
                  value={form.position}
                  onChange={(e) => setForm({ ...form, position: e.target.value })}
                  placeholder="Frontend Developer"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block text-xs font-semibold">Số CCCD / CMND *</label>
                <input
                  required
                  value={form.nationalId}
                  onChange={(e) => setForm({ ...form, nationalId: e.target.value })}
                  placeholder="079099001234"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Mã số thuế cá nhân</label>
                <input
                  value={form.taxCode}
                  onChange={(e) => setForm({ ...form, taxCode: e.target.value })}
                  placeholder="8512938471"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Ngân hàng nhận lương *</label>
                <input
                  required
                  value={form.bankName}
                  onChange={(e) => setForm({ ...form, bankName: e.target.value })}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Số tài khoản *</label>
                <input
                  required
                  value={form.bankAccount}
                  onChange={(e) => setForm({ ...form, bankAccount: e.target.value })}
                  placeholder="1029384756"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Địa chỉ thường trú / liên hệ *</label>
                <input
                  required
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  placeholder="Quận 1, TP. Hồ Chí Minh"
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold">Ngày sinh</label>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Hình thức làm việc</label>
                  <select
                    value={form.employmentType}
                    onChange={(e) => setForm({ ...form, employmentType: e.target.value })}
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                  >
                    <option value="PROBATION">Thử việc</option>
                    <option value="FULL_TIME">Chính thức (Toàn thời gian)</option>
                    <option value="PART_TIME">Bán thời gian</option>
                    <option value="CONTRACTOR">Cộng tác viên / Tư vấn</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">Người liên hệ khẩn cấp</label>
                  <input
                    value={form.emergencyContactName}
                    onChange={(e) => setForm({ ...form, emergencyContactName: e.target.value })}
                    placeholder="Họ tên người thân"
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold">SĐT khẩn cấp</label>
                  <input
                    value={form.emergencyContactPhone}
                    onChange={(e) => setForm({ ...form, emergencyContactPhone: e.target.value })}
                    placeholder="090..."
                    className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                  />
                </div>
              </div>
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-xs text-blue-800 dark:text-blue-200">
                Khi bấm <strong>Hoàn tất & Báo HR tạo hợp đồng</strong>, hệ thống sẽ ngay lập tức gửi thông báo tới phòng Nhân sự (HR) để lập Hợp đồng lao động cho bạn.
              </div>
            </div>
          )}

          <div className="flex items-center justify-between gap-3 border-t border-[var(--border-color)] pt-4">
            {step > 1 ? (
              <button
                key="prev-step-btn"
                type="button"
                onClick={() => setStep((s) => (s === 3 ? 2 : 1))}
                className="min-h-[42px] cursor-pointer rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold"
              >
                Quay lại
              </button>
            ) : (
              <span />
            )}

            {step < 3 ? (
              <button
                key="next-step-btn"
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  setStep((s) => (s === 1 ? 2 : 3));
                }}
                className="min-h-[42px] cursor-pointer rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white dark:bg-blue-600"
              >
                Tiếp tục
              </button>
            ) : (
              <button
                key="submit-onboarding-btn"
                type="submit"
                disabled={submitting}
                data-testid="submit-onboarding-btn"
                className="min-h-[42px] cursor-pointer rounded-xl bg-emerald-600 px-5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
              >
                {submitting ? 'Đang gửi hồ sơ...' : 'Hoàn tất & Báo HR tạo hợp đồng'}
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
