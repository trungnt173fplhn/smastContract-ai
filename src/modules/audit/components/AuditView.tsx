'use client';

import { useState } from 'react';
import { CheckCircle2, Search, ShieldAlert, ShieldCheck } from 'lucide-react';
import type { Role } from '@prisma/client';
import { RoleBadge } from '@/shared/components/RoleBadge';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface AuditLogRow {
  id: string;
  action: string;
  actorName: string;
  actorRole: Role;
  entityType: string;
  entityId: string;
  detailsJson: string;
  entryHash: string;
  createdAt: string;
}

export interface AuditFinOpsSummary {
  totalCalls: number;
  last24hCount: number;
  dailyQuotaThreshold: number;
  quotaWarning: boolean;
  geminiSuccessCount: number;
  fallbackCount: number;
  avgLatencyMs: number;
  totalPromptTokens: number;
  totalCandidateTokens: number;
  byRole: Record<string, number>;
}

export function AuditView({
  logs,
  integrity,
  finOps,
}: {
  logs: AuditLogRow[];
  integrity: { valid: boolean; totalEntries: number; brokenAtId: string | null };
  finOps: AuditFinOpsSummary;
}) {
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const filtered = logs.filter((log) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      log.action.toLowerCase().includes(q) ||
      log.actorName.toLowerCase().includes(q) ||
      log.entityType.toLowerCase().includes(q) ||
      log.detailsJson.toLowerCase().includes(q)
    );
  });

  const paged = paginateItems(filtered, page, pageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Nhật ký Kiểm toán & Chuỗi Hash Toàn vẹn (Audit Trail)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Mọi thay đổi trạng thái hợp đồng, chỉnh sửa gia hạn, ký số, mẫu HĐ, Policy Radar và đăng nhập đều được nối chuỗi SHA-256 bất biến.
          </p>
        </div>
        <div
          className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-bold ${
            integrity.valid
              ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
              : 'border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300'
          }`}
        >
          {integrity.valid ? (
            <>
              <CheckCircle2 className="h-4 w-4" />
              Chuỗi Hash-Chain Hợp lệ ({integrity.totalEntries} bản ghi)
            </>
          ) : (
            <>
              <ShieldAlert className="h-4 w-4" />
              Cảnh báo: Chuỗi Hash bị sai lệch tại {integrity.brokenAtId}
            </>
          )}
        </div>
      </div>

      <div
        data-testid="ai-finops-panel"
        className="rounded-2xl border border-blue-200 bg-blue-50/50 p-4 space-y-3 dark:border-blue-500/30 dark:bg-blue-950/20"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-blue-950 dark:text-blue-100">
              AI FinOps & Giám sát Hiệu năng LLM (CTO Telemetry)
            </h2>
            <p className="text-[11px] text-blue-900 dark:text-blue-200/80">
              Theo dõi độ ổn định Gemini API, độ trễ phản hồi và tiêu thụ token (không lưu PII hay prompt).
            </p>
          </div>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              finOps.quotaWarning
                ? 'bg-amber-500/20 text-amber-900 dark:text-amber-200'
                : 'bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
            }`}
          >
            24h: {finOps.last24hCount} / {finOps.dailyQuotaThreshold} lượt
          </span>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Gemini Thành công / Tổng</p>
            <p className="mt-1 text-lg font-bold">
              {finOps.geminiSuccessCount} / {finOps.totalCalls}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Độ trễ Trung bình</p>
            <p className="mt-1 text-lg font-bold">{finOps.avgLatencyMs} ms</p>
          </div>
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Tổng Tokens (In + Out)</p>
            <p className="mt-1 text-lg font-bold">
              {(finOps.totalPromptTokens + finOps.totalCandidateTokens).toLocaleString('vi-VN')}
            </p>
          </div>
          <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3">
            <p className="text-[11px] text-[var(--text-secondary)]">Lượt Fallback Engine</p>
            <p className="mt-1 text-lg font-bold">{finOps.fallbackCount}</p>
          </div>
        </div>

        {Object.keys(finOps.byRole).length > 0 && (
          <div className="flex flex-wrap gap-2 text-[11px]">
            <span className="font-semibold text-[var(--text-secondary)]">Theo vai trò:</span>
            {Object.entries(finOps.byRole).map(([r, count]) => (
              <span
                key={r}
                className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 font-semibold"
              >
                {r}: {count}
              </span>
            ))}
          </div>
        )}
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
          placeholder="Tìm action, người thực hiện, entity..."
          className="min-h-[40px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] pl-9 pr-3 text-xs outline-none focus:border-blue-500"
        />
      </div>

      <div className="space-y-2.5">
        {paged.items.map((log) => (
          <div
            key={log.id}
            className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                  <ShieldCheck className="h-3.5 w-3.5" />
                  {log.action}
                </span>
                <RoleBadge role={log.actorRole} />
                <span className="text-xs font-semibold">{log.actorName}</span>
              </div>
              <span className="text-xs text-[var(--text-secondary)]">
                {log.createdAt.replace('T', ' ').slice(0, 19)} UTC
              </span>
            </div>
            <p className="mt-2 font-mono text-[11px] text-[var(--text-secondary)] break-all">
              Entity: {log.entityType} ({log.entityId}) · Hash: {log.entryHash.slice(0, 24)}...
            </p>
            <p className="mt-1 text-xs text-[var(--text-secondary)] break-all">
              Chi tiết: {log.detailsJson}
            </p>
          </div>
        ))}
      </div>

      <PaginationBar
        totalItems={filtered.length}
        currentPage={paged.safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={setPageSize}
        itemLabel="nhật ký audit"
      />
    </div>
  );
}
