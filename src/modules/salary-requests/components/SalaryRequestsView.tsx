'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Bot,
  CheckCircle2,
  FilePlus2,
  Lock,
  Plus,
  Search,
  ShieldCheck,
  TrendingUp,
  XCircle,
} from 'lucide-react';
import type { Role, SalaryAdjustmentStatus } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import type { SalaryAiAdvisoryResult } from '@/modules/salary-requests/salary-request.service';
import { SignaturePad } from '@/modules/contracts/components/SignaturePad';
import { RoleBadge } from '@/shared/components/RoleBadge';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface SalaryCandidateOption {
  id: string;
  employeeCode: string;
  fullName: string;
  departmentId: string;
  departmentName: string;
  currentPosition: string;
  currentBaseSalary: number;
  currentAllowance: number;
  sourceContractCode: string | null;
}

export interface SalaryRequestRow {
  id: string;
  requestCode: string;
  status: SalaryAdjustmentStatus;
  departmentId: string;
  departmentName: string;
  employee: {
    id: string;
    employeeCode: string;
    fullName: string;
    position: string;
  };
  createdByName: string;
  createdByRole: Role;
  sourceContractCode: string | null;
  resultingContract: {
    id: string;
    contractCode: string;
    version: number;
    status: string;
  } | null;
  currentBaseSalary: number;
  currentAllowance: number;
  proposedBaseSalary: number;
  proposedAllowance: number;
  currentPosition: string;
  proposedPosition: string;
  effectiveDate: string;
  reason: string;
  sha256Hash: string;
  rejectionReason: string | null;
  advisory: SalaryAiAdvisoryResult | null;
  signatures: Array<{
    id: string;
    signerRole: Role;
    signerName: string;
    signatureImage: string;
    verificationCode: string;
    comment: string | null;
    signedAt: string;
  }>;
  createdAt: string;
}

const STATUS_META: Record<
  SalaryAdjustmentStatus,
  { label: string; badgeClass: string }
> = {
  PENDING_DEPT_HEAD: {
    label: 'Chờ Trưởng phòng ký',
    badgeClass: 'bg-amber-500/15 text-amber-700 dark:text-amber-300',
  },
  PENDING_DIRECTOR: {
    label: 'Chờ Giám đốc ký',
    badgeClass: 'bg-blue-500/15 text-blue-700 dark:text-blue-300',
  },
  APPROVED: {
    label: 'Đã duyệt (Chờ tạo HĐ)',
    badgeClass: 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300',
  },
  CONVERTED_TO_CONTRACT: {
    label: 'Đã lập Hợp đồng',
    badgeClass: 'bg-indigo-500/15 text-indigo-700 dark:text-indigo-300',
  },
  REJECTED: {
    label: 'Từ chối',
    badgeClass: 'bg-rose-500/15 text-rose-700 dark:text-rose-300',
  },
};

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function SalaryRequestsView({
  actor,
  requests,
  candidates,
  highlightId,
}: {
  actor: SessionActor;
  requests: SalaryRequestRow[];
  candidates: SalaryCandidateOption[];
  highlightId?: string;
}) {
  const router = useRouter();
  const [hydrated, setHydrated] = useState(false);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const [busyId, setBusyId] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const firstEmp = candidates[0] ?? null;
  const [employeeId, setEmployeeId] = useState(firstEmp?.id ?? '');
  const [proposedBaseSalary, setProposedBaseSalary] = useState(
    firstEmp ? Math.round(firstEmp.currentBaseSalary * 1.15) : 25_000_000,
  );
  const [proposedAllowance, setProposedAllowance] = useState(firstEmp?.currentAllowance ?? 2_000_000);
  const [proposedPosition, setProposedPosition] = useState(firstEmp?.currentPosition ?? '');
  const [effectiveDate, setEffectiveDate] = useState(
    new Date(Date.now() + 14 * 86400000).toISOString().slice(0, 10),
  );
  const [reason, setReason] = useState('');
  const [createSignature, setCreateSignature] = useState<string | null>(null);

  // Active signing panel per request card
  const [signingId, setSigningId] = useState<string | null>(highlightId ?? null);
  const [signImage, setSignImage] = useState<string | null>(null);
  const [signComment, setSignComment] = useState('');

  useEffect(() => {
    setHydrated(true);
  }, []);

  const canCreate = (actor.role === 'HR' || actor.role === 'DEPT_HEAD') && candidates.length > 0;
  const selectedCandidate = candidates.find((c) => c.id === employeeId) ?? null;

  function handleSelectCandidate(id: string) {
    setEmployeeId(id);
    const emp = candidates.find((c) => c.id === id);
    if (emp) {
      setProposedBaseSalary(Math.round(emp.currentBaseSalary * 1.15));
      setProposedAllowance(emp.currentAllowance);
      setProposedPosition(emp.currentPosition);
    }
  }

  async function handleCreateSubmit(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setFeedback(null);
    try {
      const res = await fetch('/api/salary-requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId,
          proposedBaseSalary: Number(proposedBaseSalary),
          proposedAllowance: Number(proposedAllowance),
          proposedPosition,
          effectiveDate,
          reason,
          signatureImage: actor.role === 'DEPT_HEAD' ? createSignature ?? undefined : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Không thể tạo tờ trình nâng lương' });
        return;
      }
      setFeedback({
        type: 'ok',
        text: `Đã lập tờ trình ${data.salaryRequest.requestCode} (SHA-256 đã khóa) và gửi luồng ký duyệt.`,
      });
      setReason('');
      setShowCreateForm(false);
      router.refresh();
    } finally {
      setCreating(false);
    }
  }

  async function handleSignDecision(
    reqId: string,
    decision: 'DEPT_HEAD_APPROVE' | 'DIRECTOR_APPROVE' | 'REJECT',
  ) {
    if (decision !== 'REJECT' && !signImage) {
      setFeedback({ type: 'err', text: 'Vui lòng vẽ hoặc chọn chữ ký điện tử trước khi duyệt.' });
      return;
    }
    setBusyId(reqId);
    setFeedback(null);
    try {
      const res = await fetch(`/api/salary-requests/${reqId}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          signatureImage: signImage ?? undefined,
          comment: signComment || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Không thể xử lý ký duyệt' });
        return;
      }
      setFeedback({
        type: 'ok',
        text:
          decision === 'REJECT'
            ? 'Đã từ chối đề xuất nâng lương.'
            : decision === 'DEPT_HEAD_APPROVE'
              ? 'Trưởng bộ phận đã ký số thành công — Đã chuyển Giám đốc phê duyệt.'
              : 'Giám đốc đã ký số duyệt ngân sách — HR có thể tạo Hợp đồng từ mức lương đã duyệt!',
      });
      setSigningId(null);
      setSignImage(null);
      setSignComment('');
      router.refresh();
    } finally {
      setBusyId(null);
    }
  }

  const filtered = requests.filter((r) => {
    if (statusFilter !== 'ALL' && r.status !== statusFilter) return false;
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      r.requestCode.toLowerCase().includes(q) ||
      r.employee.fullName.toLowerCase().includes(q) ||
      r.employee.employeeCode.toLowerCase().includes(q) ||
      r.departmentName.toLowerCase().includes(q) ||
      r.proposedPosition.toLowerCase().includes(q)
    );
  });

  const paged = paginateItems(filtered, page, pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <TrendingUp className="h-6 w-6 text-blue-600" />
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              Quy trình Đề xuất & Ký duyệt Nâng lương
            </h1>
          </div>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Trưởng bộ phận ký đánh giá KPI → Giám đốc ký duyệt ngân sách → Tự động điền vào Hợp đồng / Phụ lục
          </p>
        </div>

        {canCreate && (
          <button
            type="button"
            disabled={!hydrated}
            onClick={() => setShowCreateForm((v) => !v)}
            data-testid="toggle-create-salary-btn"
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            {showCreateForm ? 'Đóng biểu mẫu' : 'Lập Đề xuất Nâng lương'}
          </button>
        )}
      </div>

      {feedback && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm font-medium ${
            feedback.type === 'ok'
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {feedback.text}
        </div>
      )}

      {/* Create Proposal Form */}
      {showCreateForm && canCreate && (
        <form
          onSubmit={handleCreateSubmit}
          className="rounded-2xl border border-blue-500/40 bg-[var(--bg-card)] p-5 space-y-4"
        >
          <h2 className="text-sm font-bold">Lập Tờ trình Đề xuất Nâng lương Mới</h2>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Nhân sự đề xuất</label>
              <select
                value={employeeId}
                onChange={(e) => handleSelectCandidate(e.target.value)}
                data-testid="salary-employee-select"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              >
                {candidates.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.employeeCode} — {c.fullName} ({c.departmentName})
                  </option>
                ))}
              </select>
              {selectedCandidate && (
                <p className="mt-1.5 text-[11px] text-[var(--text-secondary)]">
                  Hiện hưởng: <strong>{formatVnd(selectedCandidate.currentBaseSalary)}</strong> + Phụ cấp{' '}
                  <strong>{formatVnd(selectedCandidate.currentAllowance)}</strong>
                  {selectedCandidate.sourceContractCode ? ` · ${selectedCandidate.sourceContractCode}` : ''}
                </p>
              )}
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Chức danh sau điều chỉnh</label>
              <input
                required
                value={proposedPosition}
                onChange={(e) => setProposedPosition(e.target.value)}
                data-testid="salary-position-input"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Lương cơ bản đề xuất (VNĐ)</label>
              <input
                type="number"
                required
                min={1000000}
                step={500000}
                value={proposedBaseSalary}
                onChange={(e) => setProposedBaseSalary(Number(e.target.value))}
                data-testid="salary-base-input"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Phụ cấp đề xuất (VNĐ)</label>
              <input
                type="number"
                required
                min={0}
                step={100000}
                value={proposedAllowance}
                onChange={(e) => setProposedAllowance(Number(e.target.value))}
                data-testid="salary-allowance-input"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Ngày dự kiến áp dụng</label>
              <input
                type="date"
                required
                value={effectiveDate}
                onChange={(e) => setEffectiveDate(e.target.value)}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-semibold">Lý do & Cơ sở đánh giá KPI</label>
              <input
                required
                minLength={5}
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                data-testid="salary-reason-input"
                placeholder="VD: Đạt KPI xuất sắc 2 quý liên tiếp, hoàn thành dự án Smart Contract AI"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
          </div>

          {actor.role === 'DEPT_HEAD' && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/5 p-3 space-y-2">
              <p className="text-xs font-bold text-amber-800 dark:text-amber-300">
                Ký xác nhận bước 1 ngay (Trưởng bộ phận): nếu bạn ký ngay, tờ trình sẽ đi thẳng tới Giám đốc.
              </p>
              <SignaturePad signerName={actor.fullName} onChange={setCreateSignature} />
            </div>
          )}

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreateForm(false)}
              className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={creating}
              data-testid="submit-create-salary-btn"
              className="min-h-[40px] cursor-pointer rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 disabled:opacity-60"
            >
              {creating ? 'Đang tạo & phân tích AI...' : 'Gửi Tờ trình Nâng lương'}
            </button>
          </div>
        </form>
      )}

      {/* Filter & Search Bar */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'ALL', label: `Tất cả (${requests.length})` },
            { id: 'PENDING_DEPT_HEAD', label: 'Chờ Trưởng phòng' },
            { id: 'PENDING_DIRECTOR', label: 'Chờ Giám đốc' },
            { id: 'APPROVED', label: 'Đã duyệt - Chờ tạo HĐ' },
            { id: 'CONVERTED_TO_CONTRACT', label: 'Đã lập HĐ' },
            { id: 'REJECTED', label: 'Từ chối' },
          ].map((f) => (
            <button
              key={f.id}
              type="button"
              onClick={() => {
                setStatusFilter(f.id);
                setPage(1);
              }}
              className={`min-h-[34px] cursor-pointer rounded-xl border px-3 text-xs font-semibold ${
                statusFilter === f.id
                  ? 'border-blue-600 bg-blue-900 text-white dark:bg-blue-600'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)]'
              }`}
            >
              {f.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--text-secondary)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
            placeholder="Tìm mã SLR, nhân sự, phòng ban..."
            className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] pl-9 pr-3 text-xs"
          />
        </div>
      </div>

      {/* List */}
      <div className="space-y-4">
        {paged.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center text-sm text-[var(--text-secondary)]">
            Không có tờ trình nâng lương nào phù hợp bộ lọc.
          </div>
        ) : (
          paged.items.map((req) => {
            const meta = STATUS_META[req.status];
            const highlighted = highlightId === req.id;
            const deptSig = req.signatures.find((s) => s.signerRole === 'DEPT_HEAD');
            const dirSig = req.signatures.find((s) => s.signerRole === 'DIRECTOR');
            const canDeptSign =
              actor.role === 'DEPT_HEAD' &&
              actor.departmentId === req.departmentId &&
              req.status === 'PENDING_DEPT_HEAD';
            const canDirectorSign =
              actor.role === 'DIRECTOR' && req.status === 'PENDING_DIRECTOR';
            const diffPercent =
              req.currentBaseSalary > 0
                ? (((req.proposedBaseSalary - req.currentBaseSalary) / req.currentBaseSalary) * 100).toFixed(1)
                : '0';

            return (
              <div
                key={req.id}
                data-testid={`salary-card-${req.requestCode}`}
                className={`rounded-2xl border bg-[var(--bg-card)] p-5 space-y-4 ${
                  highlighted
                    ? 'border-blue-500 ring-2 ring-blue-500/30'
                    : 'border-[var(--border-color)]'
                }`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                        {req.requestCode}
                      </span>
                      <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${meta.badgeClass}`}>
                        {meta.label}
                      </span>
                      <span className="rounded-full bg-emerald-500/10 px-2 py-0.5 text-[11px] font-bold text-emerald-700 dark:text-emerald-300">
                        +{diffPercent}% Lương CB
                      </span>
                    </div>
                    <h3 className="text-base font-bold">
                      {req.employee.fullName} ({req.employee.employeeCode}) — {req.departmentName}
                    </h3>
                    <p className="text-xs text-[var(--text-secondary)]">
                      Chức danh: <strong>{req.currentPosition}</strong> →{' '}
                      <strong className="text-[var(--text-primary)]">{req.proposedPosition}</strong> · Áp dụng từ{' '}
                      <strong>{req.effectiveDate.slice(0, 10)}</strong>
                    </p>
                  </div>

                  <div className="rounded-xl bg-[var(--bg-page)] px-3.5 py-2.5 text-xs sm:text-right">
                    <p className="text-[var(--text-secondary)]">Điều chỉnh thu nhập</p>
                    <p className="mt-0.5 font-semibold line-through text-[var(--text-secondary)]">
                      {formatVnd(req.currentBaseSalary)} (+ {formatVnd(req.currentAllowance)})
                    </p>
                    <p className="text-sm font-bold text-emerald-700 dark:text-emerald-400">
                      {formatVnd(req.proposedBaseSalary)} (+ {formatVnd(req.proposedAllowance)})
                    </p>
                  </div>
                </div>

                <p className="rounded-xl bg-[var(--bg-page)] p-3 text-xs">
                  <span className="font-semibold">Cơ sở đề xuất: </span>
                  {req.reason}
                </p>

                {req.rejectionReason && (
                  <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-700 dark:text-rose-300">
                    <strong>Lý do từ chối:</strong> {req.rejectionReason}
                  </p>
                )}

                {/* AI CFO Advisory */}
                {req.advisory && (
                  <div className="rounded-xl border border-blue-500/25 bg-blue-500/5 p-3 text-xs space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5 font-bold text-blue-700 dark:text-blue-300">
                        <Bot className="h-3.5 w-3.5" />
                        AI CFO C&B Advisor ({req.advisory.provider}) · Advisory Only
                      </span>
                      <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
                        Chi phí DN ước tính: +{formatVnd(req.advisory.annualEmployerCostDelta)}/năm · Rủi ro ngân sách:{' '}
                        <strong>{req.advisory.budgetRisk}</strong>
                      </span>
                    </div>
                    <p>{req.advisory.summary}</p>
                  </div>
                )}

                {/* 2-Level Cryptographic Signatures */}
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {[
                    { stepTitle: 'Bước 1: Trưởng bộ phận ký duyệt', sig: deptSig },
                    { stepTitle: 'Bước 2: Giám đốc ký duyệt ngân sách', sig: dirSig },
                  ].map((item) => (
                    <div
                      key={item.stepTitle}
                      className={`rounded-xl border p-3 text-xs ${
                        item.sig
                          ? 'border-emerald-500/30 bg-emerald-500/5'
                          : 'border-[var(--border-color)] bg-[var(--bg-page)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold">{item.stepTitle}</span>
                        {item.sig ? (
                          <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {item.sig.verificationCode}
                          </span>
                        ) : (
                          <span className="text-[11px] text-[var(--text-secondary)]">Chưa ký</span>
                        )}
                      </div>
                      {item.sig ? (
                        <div className="mt-2 space-y-1.5">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={item.sig.signatureImage}
                            alt={`Chữ ký ${item.sig.signerName}`}
                            className="h-12 w-full rounded-lg border border-slate-200 bg-white object-contain p-1"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <RoleBadge role={item.sig.signerRole} />
                            <span className="font-medium">{item.sig.signerName}</span>
                          </div>
                        </div>
                      ) : (
                        <p className="mt-2 text-[11px] text-[var(--text-secondary)]">
                          Đang chờ ký số lên SHA-256: <span className="font-mono">{req.sha256Hash.slice(0, 12)}...</span>
                        </p>
                      )}
                    </div>
                  ))}
                </div>

                {/* Signing Action Area */}
                {(canDeptSign || canDirectorSign) && (
                  <div className="border-t border-[var(--border-color)] pt-3">
                    {signingId !== req.id ? (
                      <button
                        type="button"
                        onClick={() => {
                          setSigningId(req.id);
                          setSignImage(null);
                          setSignComment('');
                        }}
                        data-testid={`open-salary-sign-${req.requestCode}`}
                        className="inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
                      >
                        <ShieldCheck className="h-4 w-4" />
                        {canDeptSign
                          ? 'Mở khung Ký duyệt Trưởng phòng (Bước 1)'
                          : 'Mở khung Ký duyệt Giám đốc (Bước 2)'}
                      </button>
                    ) : (
                      <div className="rounded-xl border border-emerald-500/40 bg-[var(--bg-page)] p-4 space-y-3">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold">
                            {canDeptSign
                              ? 'Ký duyệt Đề xuất Nâng lương — Cấp Trưởng bộ phận'
                              : 'Ký duyệt Ngân sách Nâng lương — Cấp Giám đốc'}
                          </span>
                          <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                            <Lock className="mr-1 inline h-3 w-3" />
                            {req.sha256Hash.slice(0, 14)}...
                          </span>
                        </div>
                        <SignaturePad signerName={actor.fullName} onChange={setSignImage} />
                        <input
                          value={signComment}
                          onChange={(e) => setSignComment(e.target.value)}
                          placeholder="Ghi chú phê duyệt hoặc lý do nếu từ chối..."
                          className="min-h-[38px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-xs"
                        />
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() =>
                              handleSignDecision(
                                req.id,
                                canDeptSign ? 'DEPT_HEAD_APPROVE' : 'DIRECTOR_APPROVE',
                              )
                            }
                            data-testid={canDeptSign ? 'dept-sign-salary-btn' : 'director-sign-salary-btn'}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-emerald-600 px-4 text-xs font-semibold text-white hover:bg-emerald-500"
                          >
                            <CheckCircle2 className="h-4 w-4" />
                            {canDeptSign ? 'Ký xác nhận & Chuyển Giám đốc' : 'Ký số Duyệt ngân sách'}
                          </button>
                          <button
                            type="button"
                            disabled={busyId === req.id}
                            onClick={() => handleSignDecision(req.id, 'REJECT')}
                            className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-4 text-xs font-semibold text-rose-700 dark:text-rose-300"
                          >
                            <XCircle className="h-4 w-4" />
                            Từ chối
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* Link to Contract creation once APPROVED */}
                {req.status === 'APPROVED' && actor.role === 'HR' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3">
                    <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                      Đề xuất đã có đủ chữ ký Trưởng phòng & Giám đốc. Bấm để tạo Hợp đồng / Phụ lục tự động điền đúng lương đã duyệt.
                    </span>
                    <Link
                      href={`/contracts/new?salaryRequestId=${req.id}`}
                      data-testid="create-contract-from-salary-btn"
                      className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                    >
                      <FilePlus2 className="h-4 w-4" />
                      Tạo Hợp đồng từ Lương đã duyệt →
                    </Link>
                  </div>
                )}

                {req.status === 'CONVERTED_TO_CONTRACT' && req.resultingContract && (
                  <div className="flex items-center justify-between rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs">
                    <span>
                      Đã chuyển thành hợp đồng/phụ lục chính thức:{' '}
                      <strong>
                        {req.resultingContract.contractCode} (v{req.resultingContract.version})
                      </strong>
                    </span>
                    <Link
                      href={`/contracts/${req.resultingContract.id}`}
                      className="font-semibold text-blue-700 hover:underline dark:text-blue-400"
                    >
                      Xem hợp đồng →
                    </Link>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      <PaginationBar
        totalItems={filtered.length}
        currentPage={paged.safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        itemLabel="tờ trình nâng lương"
      />
    </div>
  );
}
