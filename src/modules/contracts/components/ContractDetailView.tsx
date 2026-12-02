'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Bot,
  CheckCircle2,
  Clock,
  Download,
  Edit3,
  Eye,
  FileCheck2,
  GitBranch,
  Lock,
  Send,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import type { ContractType, Role } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import type { AiContractReviewResult } from '@/modules/contracts/contract-ai.service';
import {
  getContractTypeLabel,
  getDefaultClauses,
  type ContractClause,
  type ContractDiffItem,
} from '@/modules/contracts/contract.domain';
import { ContractStatusBadge, RoleBadge } from '@/shared/components/RoleBadge';
import { SignaturePad } from './SignaturePad';
import { DirectorExecutiveBriefCard } from './DirectorExecutiveBriefCard';
import { AiRedlineAndCopilotPanel } from './AiRedlineAndCopilotPanel';
import { EmployeePlainDigestCard } from './EmployeePlainDigestCard';
import { PreLockPdfReviewModal } from './PreLockPdfReviewModal';

export interface ContractDetailData {
  id: string;
  contractCode: string;
  version: number;
  parentContractId: string | null;
  template: { id: string; code: string; name: string; version: number } | null;
  title: string;
  contractType: ContractType;
  status: string;
  position: string;
  departmentName: string;
  workLocation: string;
  baseSalary: number;
  allowance: number;
  workingHours: string;
  startDate: string;
  endDate: string | null;
  clauses: ContractClause[];
  notes: string | null;
  sha256Hash: string | null;
  lockedAt: string | null;
  aiReview: AiContractReviewResult | null;
  daysUntilExpiry: number | null;
  milestoneBucket: 3 | 30 | 45 | null;
  parentDiffs: ContractDiffItem[];
  employee: {
    id: string;
    userId: string | null;
    employeeCode: string;
    fullName: string;
    email: string;
    departmentId: string;
    piiRestricted: boolean;
    nationalId: string | null;
    bankAccount: string | null;
  };
  childContracts: Array<{
    id: string;
    contractCode: string;
    version: number;
    status: string;
  }>;
  renewalReview: {
    deptHeadDecision: string;
    deptHeadNote: string | null;
    employeeResponse: string;
    employeeNote: string | null;
    hrStatus: string;
    renewedToContractId: string | null;
  } | null;
  signatures: Array<{
    id: string;
    signerRole: Role;
    signerName: string;
    signatureImage: string;
    documentHash: string;
    verificationCode: string;
    signedAt: string;
  }>;
  lineageSignatures: Array<{
    id: string;
    signerRole: Role;
    signerName: string;
    documentHash: string;
    verificationCode: string;
    signedAt: string;
    contract: {
      id: string;
      version: number;
      status: string;
    };
  }>;
  salaryAdjustment?: {
    id: string;
    requestCode: string;
    proposedBaseSalary: number;
    proposedAllowance: number;
    signatures: Array<{
      signerRole: Role;
      signerName: string;
      verificationCode: string;
    }>;
  } | null;
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function ContractDetailView({
  actor,
  contract,
}: {
  actor: SessionActor;
  contract: ContractDetailData;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [aiReview, setAiReview] = useState<AiContractReviewResult | null>(contract.aiReview);
  const [runningAi, setRunningAi] = useState(false);
  const [signatureData, setSignatureData] = useState<string | null>(null);
  const [directorComment, setDirectorComment] = useState('');

  const [deptDecision, setDeptDecision] = useState<'APPROVE_RENEWAL' | 'RECOMMEND_TERMINATION'>(
    'APPROVE_RENEWAL',
  );
  const [deptNote, setDeptNote] = useState(contract.renewalReview?.deptHeadNote ?? '');
  const [empResponse, setEmpResponse] = useState<
    'AGREE_RENEWAL' | 'DECLINE_RENEWAL' | 'REQUEST_DISCUSSION'
  >('AGREE_RENEWAL');
  const [empNote, setEmpNote] = useState(contract.renewalReview?.employeeNote ?? '');
  const [deptAssistBusy, setDeptAssistBusy] = useState(false);
  const [deptSalaryHint, setDeptSalaryHint] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [previewPdfUrl, setPreviewPdfUrl] = useState<string | null>(null);
  const [previewSha256, setPreviewSha256] = useState<string | null>(null);
  const [loadingPdf, setLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [verifyingSigId, setVerifyingSigId] = useState<string | null>(null);
  const [sigVerifyResults, setSigVerifyResults] = useState<
    Record<string, { valid: boolean; recomputedHash: string }>
  >({});

  async function handleVerifySignature(sigId: string) {
    setVerifyingSigId(sigId);
    try {
      const res = await fetch(`/api/signatures/${sigId}/verify`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setSigVerifyResults((prev) => ({
          ...prev,
          [sigId]: { valid: data.valid, recomputedHash: data.recomputedHash },
        }));
      }
    } finally {
      setVerifyingSigId(null);
    }
  }

  useEffect(() => {
    setHydrated(true);
  }, []);

  useEffect(() => {
    return () => {
      if (previewPdfUrl) URL.revokeObjectURL(previewPdfUrl);
    };
  }, [previewPdfUrl]);

  async function openDetailPdfReviewModal() {
    setPreviewOpen(true);
    setLoadingPdf(true);
    setPdfError(null);
    if (previewPdfUrl) {
      URL.revokeObjectURL(previewPdfUrl);
      setPreviewPdfUrl(null);
    }
    try {
      const res = await fetch(`/api/contracts/${contract.id}/export?format=pdf&disposition=inline`);
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        setPdfError(errData.error ?? 'Không thể tải bản xem trước PDF');
        return;
      }
      setPreviewSha256(res.headers.get('X-Preview-Sha256'));
      const blob = await res.blob();
      setPreviewPdfUrl(URL.createObjectURL(blob));
    } catch {
      setPdfError('Lỗi kết nối khi tải bản xem trước PDF');
    } finally {
      setLoadingPdf(false);
    }
  }

  const [showRenewalEditor, setShowRenewalEditor] = useState(false);
  const defaultNewStart = contract.endDate
    ? new Date(new Date(contract.endDate).getTime() + 86400000).toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
  const defaultNewEnd = new Date(
    new Date(defaultNewStart).getTime() + 365 * 24 * 60 * 60 * 1000,
  )
    .toISOString()
    .slice(0, 10);

  const [renewForm, setRenewForm] = useState({
    title: `${contract.title.replace(/ \(Gia hạn.*\)$/, '')} (Gia hạn v${contract.version + 1})`,
    contractType: (contract.contractType === 'PROBATION'
      ? 'FIXED_TERM_12M'
      : contract.contractType) as ContractType,
    position: contract.position,
    workLocation: contract.workLocation,
    baseSalary: contract.baseSalary,
    allowance: contract.allowance,
    workingHours: contract.workingHours,
    startDate: defaultNewStart,
    endDate: defaultNewEnd,
    notes: contract.notes ?? '',
    clauses: contract.clauses,
    submitToDirector: true,
  });

  const isDraftEditable =
    actor.role === 'HR' && (contract.status === 'DRAFT' || contract.status === 'REJECTED');
  const isRenewalEligible = contract.status === 'ACTIVE' || contract.status === 'EXPIRING_SOON';
  const isDirectorSignable = actor.role === 'DIRECTOR' && contract.status === 'PENDING_DIRECTOR';
  const isEmployeeSignable =
    actor.role === 'EMPLOYEE' &&
    contract.status === 'PENDING_EMPLOYEE' &&
    (contract.employee.userId === actor.id || actor.employeeProfileId === contract.employee.id);

  async function runAiReview() {
    setRunningAi(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/ai-review`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setAiReview(data.review);
        setFeedback({ type: 'ok', text: 'AI đã cập nhật kết quả rà soát điều khoản (chỉ mang tính tư vấn).' });
      }
    } finally {
      setRunningAi(false);
    }
  }

  async function submitDraftToDirector() {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/submit`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Lỗi trình ký' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Đã khóa SHA-256 và trình Giám đốc phê duyệt & ký số!' });
      setPreviewOpen(false);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleDeptHeadReview(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DEPT_HEAD_REVIEW',
          decision: deptDecision,
          note: deptNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Không thể lưu đánh giá' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Đã gửi đánh giá của Trưởng bộ phận về cho HR.' });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleEmployeeRenewalResponse(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'EMPLOYEE_RESPONSE',
          response: empResponse,
          note: empNote,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Không thể gửi phản hồi' });
        return;
      }
      setFeedback({ type: 'ok', text: 'Đã gửi phản hồi gia hạn tới HR.' });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleHrRenewWithEdits(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/renewal`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'HR_RENEW_WITH_EDITS',
          ...renewForm,
          baseSalary: Number(renewForm.baseSalary),
          allowance: Number(renewForm.allowance),
          endDate: renewForm.contractType === 'INDEFINITE' ? null : renewForm.endDate,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Không thể tạo phiên bản gia hạn' });
        return;
      }
      setShowRenewalEditor(false);
      window.location.assign(`/contracts/${data.contract.id}`);
    } finally {
      setBusy(false);
    }
  }

  async function handleSign(decision: 'APPROVE_AND_SIGN' | 'REJECT' | 'EMPLOYEE_SIGN') {
    setBusy(true);
    setFeedback(null);
    try {
      const res = await fetch(`/api/contracts/${contract.id}/sign`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          decision,
          signatureImage: signatureData ?? undefined,
          comment: directorComment || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setFeedback({ type: 'err', text: data.error ?? 'Thao tác ký số thất bại' });
        return;
      }
      setFeedback({
        type: 'ok',
        text:
          decision === 'REJECT'
            ? 'Đã từ chối và trả hợp đồng về cho HR chỉnh sửa.'
            : 'Đã thực hiện Ký số điện tử & lưu chứng từ SHA-256!',
      });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex flex-wrap items-center gap-2.5">
          <Link
            href="/contracts"
            className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Danh sách HĐ
          </Link>
          <span className="font-mono text-sm font-bold text-blue-700 dark:text-blue-400">
            {contract.contractCode} · v{contract.version}
          </span>
          <ContractStatusBadge status={contract.status} />
          {contract.milestoneBucket && (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-600 px-2.5 py-0.5 text-xs font-bold text-white">
              <Clock className="h-3.5 w-3.5" />
              Còn {contract.daysUntilExpiry} ngày (Mốc {contract.milestoneBucket}d)
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <a
            href={`/api/contracts/${contract.id}/export?format=pdf`}
            download={`${contract.contractCode}-v${contract.version}.pdf`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <Download className="h-4 w-4" />
            Tải PDF
          </a>
          <a
            href={`/api/contracts/${contract.id}/export?format=docx`}
            download={`${contract.contractCode}-v${contract.version}.docx`}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3.5 text-xs font-semibold hover:bg-[var(--bg-muted)]"
          >
            <Download className="h-4 w-4" />
            Tải Word (.docx)
          </a>
        </div>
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

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-4">
            <div className="border-b border-[var(--border-color)] pb-3">
              <h1 className="text-lg font-bold sm:text-xl">{contract.title}</h1>
              <p className="mt-1 text-xs text-[var(--text-secondary)]">
                Người lao động:{' '}
                <Link
                  href={`/employees/${contract.employee.id}`}
                  className="font-bold text-blue-700 hover:underline dark:text-blue-400"
                >
                  {contract.employee.fullName}
                </Link>{' '}
                ({contract.employee.employeeCode}) · {contract.departmentName}
                {contract.template ? ` · Mẫu: ${contract.template.code} (v${contract.template.version})` : ''}
              </p>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
              <div className="rounded-xl bg-[var(--bg-page)] p-3">
                <span className="text-[var(--text-secondary)]">Chức danh & Địa điểm</span>
                <p className="mt-1 font-semibold">{contract.position}</p>
                <p className="text-[var(--text-secondary)]">{contract.workLocation}</p>
              </div>
              <div className="rounded-xl bg-[var(--bg-page)] p-3">
                <span className="text-[var(--text-secondary)]">Thu nhập thỏa thuận</span>
                <p className="mt-1 font-semibold text-blue-700 dark:text-blue-400">
                  Lương CB: {formatVnd(contract.baseSalary)}
                </p>
                <p className="text-[var(--text-secondary)]">Phụ cấp: {formatVnd(contract.allowance)}</p>
              </div>
              <div className="rounded-xl bg-[var(--bg-page)] p-3">
                <span className="text-[var(--text-secondary)]">Thời hạn hợp đồng</span>
                <p className="mt-1 font-semibold">
                  {contract.startDate.slice(0, 10)} →{' '}
                  {contract.endDate ? contract.endDate.slice(0, 10) : 'Không xác định thời hạn'}
                </p>
                <p className="text-[var(--text-secondary)]">{contract.workingHours}</p>
              </div>
              <div className="rounded-xl bg-[var(--bg-page)] p-3">
                <span className="text-[var(--text-secondary)]">Toàn vẹn SHA-256</span>
                {contract.sha256Hash ? (
                  <p className="mt-1 break-all font-mono text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                    <Lock className="mr-1 inline h-3 w-3" />
                    {contract.sha256Hash}
                  </p>
                ) : (
                  <p className="mt-1 text-[var(--text-secondary)]">Bản nháp (Chưa khóa ký)</p>
                )}
              </div>
            </div>

            {contract.salaryAdjustment && (
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-500/35 bg-emerald-500/10 p-3 text-xs">
                <div>
                  <span className="font-bold text-emerald-700 dark:text-emerald-300">
                    Căn cứ Tờ trình nâng lương đã duyệt: {contract.salaryAdjustment.requestCode}
                  </span>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Đã ký bởi:{' '}
                    {contract.salaryAdjustment.signatures
                      .map((s) => `${s.signerName} (${s.signerRole} · ${s.verificationCode})`)
                      .join(' · ')}
                  </p>
                </div>
                <Link
                  href={`/salary-requests?highlight=${contract.salaryAdjustment.id}`}
                  className="font-semibold text-emerald-700 hover:underline dark:text-emerald-300"
                >
                  Xem tờ trình →
                </Link>
              </div>
            )}

            {(contract.parentContractId || contract.childContracts.length > 0) && (
              <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 p-3 text-xs">
                <GitBranch className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />
                <span className="font-semibold">Chuỗi phiên bản hợp đồng (bảo toàn bản cũ):</span>
                {contract.parentContractId && (
                  <Link
                    href={`/contracts/${contract.parentContractId}`}
                    className="underline font-medium text-indigo-700 dark:text-indigo-300"
                  >
                    ← Xem bản cũ (v{contract.version - 1})
                  </Link>
                )}
                {contract.childContracts.map((ch) => (
                  <Link
                    key={ch.id}
                    href={`/contracts/${ch.id}`}
                    className="underline font-medium text-indigo-700 dark:text-indigo-300"
                  >
                    Xem bản gia hạn v{ch.version} →
                  </Link>
                ))}
              </div>
            )}

            {contract.parentDiffs.length > 0 && (
              <div className="rounded-xl border border-blue-500/30 bg-blue-500/5 p-3.5 space-y-2">
                <p className="text-xs font-bold text-blue-800 dark:text-blue-300">
                  Thay đổi HR đã chỉnh sửa so với phiên bản trước:
                </p>
                <div className="space-y-1.5 text-xs">
                  {contract.parentDiffs.map((d) => (
                    <div
                      key={d.field}
                      className="flex flex-col gap-1 rounded-lg bg-[var(--bg-card)] p-2 sm:flex-row sm:items-center sm:justify-between"
                    >
                      <span className="font-semibold">{d.label}</span>
                      <span className="text-[var(--text-secondary)]">
                        <span className="line-through">{d.oldValue}</span> →{' '}
                        <strong className="text-emerald-600 dark:text-emerald-400">{d.newValue}</strong>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3 pt-2">
              <h2 className="text-sm font-bold">Nội dung điều khoản</h2>
              {contract.clauses.map((cl) => (
                <div key={cl.id} className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5">
                  <p className="text-xs font-bold text-blue-900 dark:text-blue-300">{cl.title}</p>
                  <p className="mt-1 text-xs leading-relaxed text-[var(--text-secondary)]">{cl.content}</p>
                </div>
              ))}
            </div>

            {contract.notes && (
              <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-xs">
                <span className="font-semibold">Ghi chú: </span>
                <span className="text-[var(--text-secondary)]">{contract.notes}</span>
              </div>
            )}

            <div className="border-t border-[var(--border-color)] pt-4 space-y-3" data-testid="contract-signing-history">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-bold">
                  Lịch sử Ký số Phiên bản v{contract.version} ({contract.signatures.length})
                </h2>
                <Link
                  href={`/employees/${contract.employee.id}`}
                  className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Hồ sơ & Tất cả HĐ của {contract.employee.fullName} →
                </Link>
              </div>
              {contract.signatures.length === 0 ? (
                <p className="text-xs text-[var(--text-secondary)]">Chưa có chữ ký điện tử trên phiên bản này.</p>
              ) : (
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {contract.signatures.map((sig) => {
                    const verified = sigVerifyResults[sig.id];
                    return (
                      <div
                        key={sig.id}
                        data-testid={`contract-sig-card-${sig.verificationCode}`}
                        className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <RoleBadge role={sig.signerRole} />
                          <span className="font-mono text-[11px] font-bold text-emerald-700 dark:text-emerald-400">
                            {sig.verificationCode}
                          </span>
                        </div>
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={sig.signatureImage}
                          alt={`Chữ ký của ${sig.signerName}`}
                          className="h-16 w-full rounded-lg border border-slate-200 bg-white object-contain p-1"
                        />
                        <p className="text-xs font-semibold">{sig.signerName}</p>
                        <p className="text-[11px] text-[var(--text-secondary)]">
                          Ký lúc: {sig.signedAt.replace('T', ' ').slice(0, 19)} UTC
                        </p>
                        <p className="truncate font-mono text-[10px] text-[var(--text-secondary)]">
                          SHA-256: {sig.documentHash}
                        </p>
                        <button
                          type="button"
                          disabled={verifyingSigId === sig.id}
                          onClick={() => handleVerifySignature(sig.id)}
                          data-testid={`verify-contract-sig-${sig.id}`}
                          className="inline-flex min-h-[34px] w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 text-[11px] font-semibold hover:bg-[var(--bg-muted)]"
                        >
                          <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                          {verifyingSigId === sig.id ? 'Đang kiểm chứng...' : 'Kiểm chứng SHA-256'}
                        </button>
                        {verified && (
                          <p
                            className={`flex items-center gap-1 rounded-lg px-2 py-1 text-[11px] font-semibold ${
                              verified.valid
                                ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                                : 'bg-rose-500/15 text-rose-700 dark:text-rose-300'
                            }`}
                          >
                            {verified.valid ? (
                              <>
                                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                                Toàn vẹn SHA-256 hợp lệ (chưa bị chỉnh sửa)
                              </>
                            ) : (
                              <>
                                <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                                CẢNH BÁO: Hash không khớp!
                              </>
                            )}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Full Cross-Version Signing Timeline */}
              {contract.lineageSignatures.length > 0 && (
                <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 space-y-2">
                  <p className="text-xs font-bold">
                    Nhật ký Lịch sử Ký toàn bộ các phiên bản của {contract.contractCode} ({contract.lineageSignatures.length} lượt ký):
                  </p>
                  <div className="space-y-1.5">
                    {contract.lineageSignatures.map((ls) => {
                      const verified = sigVerifyResults[ls.id];
                      return (
                        <div
                          key={ls.id}
                          className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-[var(--bg-card)] px-3 py-2 text-xs"
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <Link
                              href={`/contracts/${ls.contract.id}`}
                              className="font-mono font-bold text-blue-600 hover:underline dark:text-blue-400"
                            >
                              v{ls.contract.version}
                            </Link>
                            <RoleBadge role={ls.signerRole} />
                            <span className="font-medium">{ls.signerName}</span>
                            <span className="font-mono text-[11px] text-[var(--text-secondary)]">
                              {ls.verificationCode} · {ls.signedAt.slice(0, 10)}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            {verified ? (
                              <span
                                className={`text-[11px] font-semibold ${
                                  verified.valid
                                    ? 'text-emerald-600 dark:text-emerald-400'
                                    : 'text-rose-600 dark:text-rose-400'
                                }`}
                              >
                                {verified.valid ? '✓ SHA-256 OK' : '✕ Mismatch'}
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={verifyingSigId === ls.id}
                                onClick={() => handleVerifySignature(ls.id)}
                                className="cursor-pointer rounded-md border border-[var(--border-color)] px-2 py-0.5 text-[11px] font-semibold hover:bg-[var(--bg-muted)]"
                              >
                                Kiểm chứng
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-5 lg:col-span-5">
          {(actor.role === 'DIRECTOR' || actor.role === 'HR') && (
            <DirectorExecutiveBriefCard contractId={contract.id} />
          )}
          {actor.role === 'EMPLOYEE' && (
            <EmployeePlainDigestCard contractId={contract.id} />
          )}

          {isDraftEditable && (
            <div className="rounded-2xl border border-blue-500/40 bg-[var(--bg-card)] p-4 space-y-3">
              <h2 className="text-sm font-bold">Thao tác HR (Bản Nháp / Cần chỉnh sửa)</h2>
              <p className="text-xs text-[var(--text-secondary)]">
                Hợp đồng đang mở chỉnh sửa. Xem lại đúng bản PDF trước khi bấm khóa SHA-256 và trình Giám đốc ký số.
              </p>
              <button
                type="button"
                disabled={busy}
                onClick={openDetailPdfReviewModal}
                data-testid="detail-preview-pdf-btn"
                className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 text-xs font-semibold text-amber-800 hover:bg-amber-500/20 dark:text-amber-300"
              >
                <Eye className="h-4 w-4" />
                Xem trước PDF (Trước khi mã hóa)
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={openDetailPdfReviewModal}
                data-testid="submit-to-director-btn"
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                <Send className="h-4 w-4" />
                Khóa SHA-256 & Trình Giám đốc Ký số
              </button>
            </div>
          )}

          {isDirectorSignable && (
            <div className="rounded-2xl border border-emerald-500/40 bg-[var(--bg-card)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <FileCheck2 className="h-5 w-5 text-emerald-600" />
                <h2 className="text-sm font-bold">Phê duyệt cuối & Ký số Điện tử (Giám đốc)</h2>
              </div>
              <SignaturePad signerName={actor.fullName} onChange={setSignatureData} />
              <input
                value={directorComment}
                onChange={(e) => setDirectorComment(e.target.value)}
                placeholder="Ghi chú phê duyệt hoặc lý do nếu từ chối..."
                className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs"
              />
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSign('APPROVE_AND_SIGN')}
                  data-testid="director-sign-btn"
                  className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Duyệt & Ký số
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleSign('REJECT')}
                  className="flex min-h-[42px] cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 hover:bg-rose-500/20 dark:text-rose-300"
                >
                  <XCircle className="h-4 w-4" />
                  Từ chối (Trả HR)
                </button>
              </div>
            </div>
          )}

          {isEmployeeSignable && (
            <div className="rounded-2xl border border-teal-500/40 bg-[var(--bg-card)] p-4 space-y-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-5 w-5 text-teal-600" />
                <h2 className="text-sm font-bold">Ký xác nhận phía Nhân viên</h2>
              </div>
              <p className="text-xs text-[var(--text-secondary)]">
                Giám đốc đã ký số hợp đồng này. Vui lòng ký xác nhận để hợp đồng chính thức có hiệu lực.
              </p>
              <SignaturePad signerName={actor.fullName} onChange={setSignatureData} />
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSign('EMPLOYEE_SIGN')}
                data-testid="employee-sign-btn"
                className="flex min-h-[44px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-teal-600 px-4 text-xs font-semibold text-white hover:bg-teal-500"
              >
                <CheckCircle2 className="h-4 w-4" />
                Ký xác nhận & Kích hoạt hợp đồng
              </button>
            </div>
          )}

          {(isRenewalEligible || contract.renewalReview) && (
            <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-3.5">
              <h2 className="text-sm font-bold">Quy trình Gia hạn / Tái ký Hợp đồng</h2>

              <div className="space-y-2 rounded-xl bg-[var(--bg-page)] p-3 text-xs">
                <div className="flex items-center justify-between">
                  <span className="text-[var(--text-secondary)]">1. Trưởng bộ phận:</span>
                  <span className="font-bold">
                    {contract.renewalReview?.deptHeadDecision === 'APPROVE_RENEWAL'
                      ? 'Đề xuất tái ký'
                      : contract.renewalReview?.deptHeadDecision === 'RECOMMEND_TERMINATION'
                        ? 'Đề xuất chấm dứt'
                        : 'Chờ đánh giá'}
                  </span>
                </div>
                {contract.renewalReview?.deptHeadNote && (
                  <p className="text-[11px] italic text-[var(--text-secondary)]">
                    &ldquo;{contract.renewalReview.deptHeadNote}&rdquo;
                  </p>
                )}

                <div className="flex items-center justify-between pt-1">
                  <span className="text-[var(--text-secondary)]">2. Nhân viên:</span>
                  <span className="font-bold">
                    {contract.renewalReview?.employeeResponse === 'AGREE_RENEWAL'
                      ? 'Đồng ý gia hạn'
                      : contract.renewalReview?.employeeResponse === 'DECLINE_RENEWAL'
                        ? 'Không gia hạn'
                        : contract.renewalReview?.employeeResponse === 'REQUEST_DISCUSSION'
                          ? 'Yêu cầu trao đổi'
                          : 'Chờ phản hồi'}
                  </span>
                </div>
                {contract.renewalReview?.employeeNote && (
                  <p className="text-[11px] italic text-[var(--text-secondary)]">
                    &ldquo;{contract.renewalReview.employeeNote}&rdquo;
                  </p>
                )}
              </div>

              {isRenewalEligible &&
                actor.role === 'DEPT_HEAD' &&
                actor.departmentId === contract.employee.departmentId && (
                  <form onSubmit={handleDeptHeadReview} className="space-y-2.5 border-t border-[var(--border-color)] pt-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        Đánh giá của Trưởng bộ phận
                      </p>
                      <button
                        type="button"
                        disabled={!hydrated || deptAssistBusy}
                        data-testid="dept-ai-assist-btn"
                        onClick={async () => {
                          setDeptAssistBusy(true);
                          try {
                            const res = await fetch(
                              `/api/contracts/${contract.id}/dept-ai-assist`,
                              { method: 'POST' },
                            );
                            const data = await res.json();
                            if (res.ok && data.assist) {
                              setDeptDecision(data.assist.recommendedDecision);
                              setDeptNote(data.assist.suggestedNote);
                              setDeptSalaryHint(data.assist.salaryGuidance ?? null);
                            }
                          } finally {
                            setDeptAssistBusy(false);
                          }
                        }}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-amber-400 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 dark:border-amber-500/40 dark:bg-amber-950/50 dark:text-amber-200"
                      >
                        <Sparkles className="h-3 w-3" />
                        {deptAssistBusy ? 'Đang soạn...' : 'AI Gợi ý Nhận xét'}
                      </button>
                    </div>
                    {deptSalaryHint && (
                      <p className="rounded-lg bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200">
                        {deptSalaryHint}
                      </p>
                    )}
                    <select
                      value={deptDecision}
                      onChange={(e) =>
                        setDeptDecision(
                          e.target.value as 'APPROVE_RENEWAL' | 'RECOMMEND_TERMINATION',
                        )
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs"
                    >
                      <option value="APPROVE_RENEWAL">Đánh giá đạt — Đề xuất tái ký HĐLĐ</option>
                      <option value="RECOMMEND_TERMINATION">Đề xuất chấm dứt HĐLĐ khi hết hạn</option>
                    </select>
                    <textarea
                      required
                      rows={2}
                      value={deptNote}
                      onChange={(e) => setDeptNote(e.target.value)}
                      placeholder="Nhập nhận xét KPI, đề xuất mức lương hoặc lý do..."
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      data-testid="dept-head-submit-btn"
                      className="flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl bg-amber-600 text-xs font-semibold text-white hover:bg-amber-500"
                    >
                      Gửi đánh giá về HR
                    </button>
                  </form>
                )}

              {isRenewalEligible &&
                actor.role === 'EMPLOYEE' &&
                (contract.employee.userId === actor.id ||
                  actor.employeeProfileId === contract.employee.id) && (
                  <form
                    onSubmit={handleEmployeeRenewalResponse}
                    className="space-y-2.5 border-t border-[var(--border-color)] pt-3"
                  >
                    <p className="text-xs font-bold text-teal-700 dark:text-teal-400">
                      Phản hồi gia hạn của Nhân viên
                    </p>
                    <select
                      value={empResponse}
                      onChange={(e) =>
                        setEmpResponse(
                          e.target.value as
                            | 'AGREE_RENEWAL'
                            | 'DECLINE_RENEWAL'
                            | 'REQUEST_DISCUSSION',
                        )
                      }
                      className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs"
                    >
                      <option value="AGREE_RENEWAL">Đồng ý gia hạn hợp đồng</option>
                      <option value="REQUEST_DISCUSSION">Cần trao đổi thêm với HR về quyền lợi</option>
                      <option value="DECLINE_RENEWAL">Không tiếp tục gia hạn</option>
                    </select>
                    <textarea
                      rows={2}
                      value={empNote}
                      onChange={(e) => setEmpNote(e.target.value)}
                      placeholder="Ghi chú nguyện vọng gửi HR..."
                      className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy}
                      data-testid="employee-renewal-submit-btn"
                      className="flex min-h-[40px] w-full cursor-pointer items-center justify-center rounded-xl bg-teal-600 text-xs font-semibold text-white hover:bg-teal-500"
                    >
                      Gửi phản hồi gia hạn
                    </button>
                  </form>
                )}

              {isRenewalEligible && actor.role === 'HR' && (
                <div className="space-y-2 border-t border-[var(--border-color)] pt-3">
                  <button
                    type="button"
                    onClick={() => setShowRenewalEditor((v) => !v)}
                    data-testid="open-renewal-editor-btn"
                    className="flex min-h-[42px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                  >
                    <Edit3 className="h-4 w-4" />
                    Xác nhận Tái ký & Sửa thông tin Hợp đồng
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setRenewForm((prev) => ({
                        ...prev,
                        title: `Hợp đồng / Phụ lục Tăng lương - ${contract.employee.fullName} (v${contract.version + 1})`,
                        contractType: 'SALARY_INCREASE',
                        clauses: getDefaultClauses('SALARY_INCREASE'),
                      }));
                      setShowRenewalEditor(true);
                    }}
                    data-testid="open-salary-increase-btn"
                    className="flex min-h-[40px] w-full cursor-pointer items-center justify-center gap-2 rounded-xl border border-emerald-600/40 bg-emerald-500/10 px-4 text-xs font-semibold text-emerald-800 hover:bg-emerald-500/20 dark:text-emerald-300"
                  >
                    <Sparkles className="h-4 w-4" />
                    Lập Hợp đồng / Phụ lục Tăng lương
                  </button>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Cho phép HR cập nhật lương, phụ cấp, chức danh, thời hạn mới và tự động tạo phiên bản v{contract.version + 1} (giữ nguyên hợp đồng cũ v{contract.version} & chữ ký cũ).
                  </p>
                </div>
              )}
            </div>
          )}

          <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bot className="h-5 w-5 text-blue-600" />
                <h2 className="text-sm font-bold">AI Rà soát Điều khoản</h2>
              </div>
              <button
                type="button"
                disabled={runningAi}
                onClick={runAiReview}
                className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-[11px] font-semibold hover:bg-[var(--bg-muted)]"
              >
                <Sparkles className="h-3.5 w-3.5 text-amber-500" />
                {runningAi ? 'Đang phân tích...' : 'Phân tích lại'}
              </button>
            </div>

            {aiReview ? (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between rounded-xl bg-[var(--bg-page)] p-3">
                  <div>
                    <p className="text-xs text-[var(--text-secondary)]">Điểm tuân thủ pháp lý</p>
                    <p className="text-xl font-bold">{aiReview.overallScore}/100</p>
                  </div>
                  <span
                    className={`rounded-full px-2.5 py-1 text-xs font-bold ${
                      aiReview.overallRisk === 'high'
                        ? 'bg-rose-500/15 text-rose-600'
                        : aiReview.overallRisk === 'medium'
                          ? 'bg-amber-500/15 text-amber-700'
                          : 'bg-emerald-500/15 text-emerald-700'
                    }`}
                  >
                    Rủi ro:{' '}
                    {aiReview.overallRisk === 'high'
                      ? 'Cao'
                      : aiReview.overallRisk === 'medium'
                        ? 'Trung bình'
                        : 'Thấp'}
                  </span>
                </div>
                <p className="text-xs text-[var(--text-secondary)]">{aiReview.summary}</p>
                <div className="space-y-2">
                  {aiReview.findings.map((f, i) => (
                    <div
                      key={i}
                      className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5 text-xs space-y-1"
                    >
                      <div className="flex items-center gap-1.5 font-semibold">
                        <AlertTriangle
                          className={`h-3.5 w-3.5 shrink-0 ${
                            f.riskLevel === 'high'
                              ? 'text-rose-500'
                              : f.riskLevel === 'medium'
                                ? 'text-amber-500'
                                : 'text-emerald-500'
                          }`}
                        />
                        <span>{f.title}</span>
                      </div>
                      <p className="text-[11px] text-[var(--text-secondary)]">{f.explanation}</p>
                      <p className="text-[11px] font-medium text-blue-700 dark:text-blue-300">
                        Gợi ý: {f.recommendation}
                      </p>
                    </div>
                  ))}
                </div>
                <p className="text-[10px] text-[var(--text-secondary)]">
                  * Lưu ý: Kết quả AI chỉ mang tính tham vấn (Advisory), không tự động ký hoặc duyệt hợp đồng.
                </p>
              </div>
            ) : (
              <p className="text-xs text-[var(--text-secondary)]">
                Chưa có kết quả AI. Bấm &ldquo;Phân tích lại&rdquo; để kiểm tra điều khoản theo Bộ luật Lao động.
              </p>
            )}
          </div>

          <AiRedlineAndCopilotPanel
            contractId={contract.id}
            canRequestRedline={actor.role === 'HR'}
            isDraftEditable={isDraftEditable}
            currentClauses={contract.clauses}
            onClausesUpdated={() => router.refresh()}
          />
        </div>
      </div>

      {showRenewalEditor && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleHrRenewWithEdits}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <div>
                <h3 className="text-base font-bold">
                  Chỉnh sửa thông tin Hợp đồng Gia hạn (Sinh bản v{contract.version + 1})
                </h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  Bản gốc v{contract.version} được giữ nguyên toàn vẹn pháp lý; thay đổi sẽ lưu thành phiên bản mới.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowRenewalEditor(false)}
                className="cursor-pointer rounded-lg px-2 py-1 text-xs font-semibold hover:bg-[var(--bg-muted)]"
              >
                Đóng
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Tiêu đề hợp đồng mới</label>
                <input
                  required
                  value={renewForm.title}
                  onChange={(e) => setRenewForm({ ...renewForm, title: e.target.value })}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Loại hợp đồng</label>
                <select
                  value={renewForm.contractType}
                  onChange={(e) =>
                    setRenewForm({ ...renewForm, contractType: e.target.value as ContractType })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                >
                  <option value="FIXED_TERM_12M">Hợp đồng Lao động (12 tháng)</option>
                  <option value="FIXED_TERM_24M">Hợp đồng Lao động (24 tháng)</option>
                  <option value="INDEFINITE">Hợp đồng Lao động (Không thời hạn)</option>
                  <option value="SALARY_INCREASE">Hợp đồng / Phụ lục Tăng lương</option>
                  <option value="ADDENDUM">Phụ lục Gia hạn / Điều chỉnh</option>
                </select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Chức danh mới</label>
                <input
                  required
                  value={renewForm.position}
                  onChange={(e) => setRenewForm({ ...renewForm, position: e.target.value })}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Lương cơ bản mới (VND)</label>
                <input
                  type="number"
                  required
                  value={renewForm.baseSalary}
                  onChange={(e) =>
                    setRenewForm({ ...renewForm, baseSalary: Number(e.target.value) })
                  }
                  data-testid="renew-salary-input"
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Phụ cấp mới (VND)</label>
                <input
                  type="number"
                  required
                  value={renewForm.allowance}
                  onChange={(e) =>
                    setRenewForm({ ...renewForm, allowance: Number(e.target.value) })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Ngày hiệu lực mới</label>
                <input
                  type="date"
                  required
                  value={renewForm.startDate}
                  onChange={(e) => setRenewForm({ ...renewForm, startDate: e.target.value })}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              {renewForm.contractType !== 'INDEFINITE' &&
                renewForm.contractType !== 'SALARY_INCREASE' &&
                renewForm.contractType !== 'ADDENDUM' && (
                  <div>
                    <label className="mb-1 block text-xs font-semibold">Ngày hết hạn mới</label>
                    <input
                      type="date"
                      required
                      value={renewForm.endDate}
                      onChange={(e) => setRenewForm({ ...renewForm, endDate: e.target.value })}
                      className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                    />
                  </div>
                )}
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Ghi chú điều chỉnh gia hạn</label>
                <textarea
                  rows={2}
                  value={renewForm.notes}
                  onChange={(e) => setRenewForm({ ...renewForm, notes: e.target.value })}
                  className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-2.5 text-sm"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={renewForm.submitToDirector}
                onChange={(e) =>
                  setRenewForm({ ...renewForm, submitToDirector: e.target.checked })
                }
              />
              Khóa SHA-256 và trình ngay Giám đốc ký số sau khi tạo bản v{contract.version + 1}
            </label>

            <div className="flex justify-end gap-2 border-t border-[var(--border-color)] pt-3">
              <button
                type="button"
                onClick={() => setShowRenewalEditor(false)}
                className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                data-testid="confirm-renew-submit-btn"
                className="min-h-[40px] cursor-pointer rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
              >
                {busy ? 'Đang tạo bản gia hạn...' : `Tạo bản gia hạn v${contract.version + 1}`}
              </button>
            </div>
          </form>
        </div>
      )}

      <PreLockPdfReviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        summary={{
          title: contract.title,
          employeeLabel: `${contract.employee.fullName} (${contract.employee.employeeCode})`,
          contractTypeLabel: getContractTypeLabel(contract.contractType),
          baseSalary: contract.baseSalary,
          allowance: contract.allowance,
          periodLabel: `${contract.startDate.slice(0, 10)} → ${
            contract.endDate ? contract.endDate.slice(0, 10) : 'Không xác định'
          }`,
          salaryRequestCode: contract.salaryAdjustment?.requestCode ?? null,
        }}
        pdfUrl={previewPdfUrl}
        previewSha256={previewSha256}
        loadingPdf={loadingPdf}
        pdfError={pdfError}
        submittingLock={busy}
        onConfirmLock={isDraftEditable ? submitDraftToDirector : undefined}
      />
    </div>
  );
}
