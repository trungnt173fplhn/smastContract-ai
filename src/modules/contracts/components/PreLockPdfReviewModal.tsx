'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, ExternalLink, FileText, Lock, ShieldCheck, X } from 'lucide-react';

export interface PreLockSummary {
  title: string;
  employeeLabel: string;
  contractTypeLabel: string;
  baseSalary: number;
  allowance: number;
  periodLabel: string;
  salaryRequestCode?: string | null;
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function PreLockPdfReviewModal({
  open,
  onClose,
  summary,
  pdfUrl,
  previewSha256,
  loadingPdf,
  pdfError,
  submittingLock,
  onConfirmLock,
  lockButtonLabel = 'Xác nhận Mã hóa SHA-256 & Trình Giám đốc',
}: {
  open: boolean;
  onClose: () => void;
  summary: PreLockSummary;
  pdfUrl: string | null;
  previewSha256: string | null;
  loadingPdf: boolean;
  pdfError: string | null;
  submittingLock: boolean;
  onConfirmLock?: () => Promise<void> | void;
  lockButtonLabel?: string;
}) {
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    if (open) {
      setChecked(false);
    }
  }, [open, pdfUrl]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-3 backdrop-blur-xs sm:p-5"
      data-testid="prelock-pdf-modal"
    >
      <div className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-color)] px-5 py-3.5">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-amber-500/15 text-amber-600 dark:text-amber-400">
              <FileText className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h2 className="truncate text-sm font-bold sm:text-base">
                Kiểm duyệt Bản PDF Trước khi Khóa Mã hóa SHA-256
              </h2>
              <p className="truncate text-xs text-[var(--text-secondary)]">
                Đối chiếu bản in A4 chính xác trước khi băm mật mã bất biến và trình Giám đốc ký số
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Đóng cửa sổ xem trước PDF"
            className="flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-color)] hover:bg-[var(--bg-muted)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        <div className="grid flex-1 grid-cols-1 gap-4 overflow-y-auto p-4 lg:grid-cols-12 sm:p-5">
          {/* Left Checklist */}
          <div className="space-y-3 lg:col-span-4">
            <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 text-xs space-y-2.5">
              <p className="font-bold text-[var(--text-primary)]">Thông số đối soát nhanh</p>
              <div>
                <span className="text-[var(--text-secondary)]">Tiêu đề:</span>
                <p className="font-semibold">{summary.title}</p>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Nhân sự:</span>
                <p className="font-semibold">{summary.employeeLabel}</p>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Loại hợp đồng:</span>
                <p className="font-semibold">{summary.contractTypeLabel}</p>
              </div>
              <div className="grid grid-cols-2 gap-2 border-t border-[var(--border-color)] pt-2">
                <div>
                  <span className="text-[var(--text-secondary)]">Lương cơ bản</span>
                  <p className="font-bold text-blue-700 dark:text-blue-400">
                    {formatVnd(summary.baseSalary)}
                  </p>
                </div>
                <div>
                  <span className="text-[var(--text-secondary)]">Phụ cấp</span>
                  <p className="font-bold">{formatVnd(summary.allowance)}</p>
                </div>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Thời hạn:</span>
                <p className="font-semibold">{summary.periodLabel}</p>
              </div>
              {summary.salaryRequestCode && (
                <div className="rounded-lg bg-emerald-500/10 px-2.5 py-2 text-emerald-700 dark:text-emerald-300">
                  Căn cứ duyệt lương: <strong>{summary.salaryRequestCode}</strong>
                </div>
              )}
            </div>

            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 text-xs space-y-1.5">
              <div className="flex items-center gap-1.5 font-bold text-emerald-700 dark:text-emerald-400">
                <ShieldCheck className="h-4 w-4" />
                SHA-256 dự kiến sẽ khóa
              </div>
              <p className="break-all font-mono text-[11px] text-[var(--text-secondary)]">
                {previewSha256 ?? 'Đang tính toán digest từ nội dung PDF...'}
              </p>
              {pdfUrl && (
                <a
                  href={pdfUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 pt-1 text-[11px] font-semibold text-blue-600 hover:underline dark:text-blue-400"
                >
                  Mở PDF ở tab mới
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          </div>

          {/* Right PDF Viewer */}
          <div className="lg:col-span-8 flex flex-col min-h-[380px]">
            {loadingPdf ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-dashed border-[var(--border-color)] bg-[var(--bg-page)] p-8 text-xs text-[var(--text-secondary)]">
                Đang kết xuất bản xem trước PDF A4...
              </div>
            ) : pdfError ? (
              <div className="flex flex-1 items-center justify-center rounded-xl border border-rose-500/40 bg-rose-500/10 p-6 text-xs font-medium text-rose-700 dark:text-rose-300">
                {pdfError}
              </div>
            ) : pdfUrl ? (
              <iframe
                src={pdfUrl}
                title="Bản xem trước PDF hợp đồng trước khi mã hóa SHA-256"
                data-testid="prelock-pdf-iframe"
                className="h-[430px] w-full flex-1 rounded-xl border border-[var(--border-color)] bg-white"
              />
            ) : null}
          </div>
        </div>

        {/* Footer */}
        <div className="flex flex-col gap-3 border-t border-[var(--border-color)] bg-[var(--bg-page)] px-5 py-3.5 sm:flex-row sm:items-center sm:justify-between">
          {onConfirmLock ? (
            <label className="flex cursor-pointer items-center gap-2.5 text-xs font-medium text-[var(--text-primary)]">
              <input
                type="checkbox"
                checked={checked}
                onChange={(e) => setChecked(e.target.checked)}
                data-testid="confirm-pdf-reviewed-checkbox"
                className="h-4 w-4 rounded accent-blue-700"
              />
              <span>
                Tôi đã xem lại bản PDF trên và xác nhận số liệu khớp 100% trước khi khóa mã hóa SHA-256.
              </span>
            </label>
          ) : (
            <span className="text-xs text-[var(--text-secondary)]">
              Đây là bản PDF xem trước trước khi khóa chữ ký điện tử.
            </span>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 text-xs font-semibold hover:bg-[var(--bg-muted)]"
            >
              Quay lại chỉnh sửa
            </button>
            {onConfirmLock && (
              <button
                type="button"
                disabled={!checked || loadingPdf || Boolean(pdfError) || submittingLock}
                onClick={onConfirmLock}
                data-testid="confirm-lock-sha256-btn"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-blue-600"
              >
                <Lock className="h-3.5 w-3.5" />
                <CheckCircle2 className="h-3.5 w-3.5" />
                {submittingLock ? 'Đang khóa SHA-256...' : lockButtonLabel}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
