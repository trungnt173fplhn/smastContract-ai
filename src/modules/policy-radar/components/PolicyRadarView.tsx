'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  ExternalLink,
  Plus,
  Radar,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { SessionActor } from '@/core/security/rbac';
import type { PolicyAiAnalysisResult, PolicyScanSummary } from '@/modules/policy-radar/policy-radar.types';
import type { PolicyBlastContractItem } from '@/modules/policy-radar/policy-action.service';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface PolicySourceRow {
  id: string;
  name: string;
  authority: string;
  sourceType: 'RSS' | 'HTML';
  url: string;
  keywords: string;
  isActive: boolean;
  lastScannedAt: string | null;
  lastError: string | null;
  updatesCount: number;
}

export interface PolicyUpdateRow {
  id: string;
  title: string;
  sourceUrl: string;
  publishedAt: string | null;
  rawSummary: string;
  contentHash: string;
  impactLevel: 'HIGH' | 'MEDIUM' | 'LOW' | 'NONE';
  affectedClauses: string[];
  aiAnalysis: PolicyAiAnalysisResult | null;
  reviewStatus: 'NEW' | 'ACKNOWLEDGED' | 'APPLIED_TO_TEMPLATE';
  createdAt: string;
  source: {
    name: string;
    authority: string;
    sourceType: 'RSS' | 'HTML';
  };
}

export function PolicyRadarView({
  actor,
  sources,
  updates,
  highlightId,
}: {
  actor: SessionActor;
  sources: PolicySourceRow[];
  updates: PolicyUpdateRow[];
  highlightId?: string;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<'updates' | 'sources'>('updates');
  const [impactFilter, setImpactFilter] = useState<'ALL' | 'HIGH' | 'MEDIUM' | 'LOW'>('ALL');
  const [updatesPage, setUpdatesPage] = useState(1);
  const [updatesPageSize, setUpdatesPageSize] = useState(10);
  const [sourcesPage, setSourcesPage] = useState(1);
  const [sourcesPageSize, setSourcesPageSize] = useState(10);
  const [scanning, setScanning] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    setHydrated(true);
  }, []);
  const [scanSummary, setScanSummary] = useState<PolicyScanSummary | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [blastByPolicy, setBlastByPolicy] = useState<
    Record<
      string,
      {
        impactedContracts: PolicyBlastContractItem[];
        matchingTemplates: Array<{ id: string; code: string; name: string; version: number }>;
      }
    >
  >({});
  const [patchPreview, setPatchPreview] = useState<{
    policyId: string;
    templateId: string;
    templateCode: string;
    diff: { clauseTitle: string; beforeContent: string; afterContent: string; rationale: string };
    provider: string;
  } | null>(null);
  const [actionBusyId, setActionBusyId] = useState<string | null>(null);
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  const [newSource, setNewSource] = useState({
    name: '',
    authority: '',
    sourceType: 'RSS' as 'RSS' | 'HTML',
    url: '',
    keywords: 'lao động,lương tối thiểu,hợp đồng,bhxh,bảo hiểm xã hội,thử việc',
  });

  const filteredUpdates = updates.filter((u) => {
    if (impactFilter !== 'ALL' && u.impactLevel !== impactFilter) return false;
    return true;
  });

  async function handleRunScan() {
    setScanning(true);
    setErrorMsg(null);
    setScanSummary(null);
    try {
      const res = await fetch('/api/policy-radar/scan', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể chạy quét nguồn chính sách');
        return;
      }
      setScanSummary(data.summary);
      router.refresh();
    } finally {
      setScanning(false);
    }
  }

  async function handleAddSource(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    const res = await fetch('/api/policy-radar/sources', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(newSource),
    });
    const data = await res.json();
    if (!res.ok) {
      setErrorMsg(data.error ?? 'Không thể thêm nguồn');
      return;
    }
    setNewSource({
      name: '',
      authority: '',
      sourceType: 'RSS',
      url: '',
      keywords: 'lao động,lương tối thiểu,hợp đồng,bhxh,bảo hiểm xã hội,thử việc',
    });
    router.refresh();
  }

  async function handleToggleSource(src: PolicySourceRow) {
    await fetch(`/api/policy-radar/sources/${src.id}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ isActive: !src.isActive }),
    });
    router.refresh();
  }

  async function handleDeleteSource(id: string) {
    await fetch(`/api/policy-radar/sources/${id}`, { method: 'DELETE' });
    router.refresh();
  }

  async function handleAcknowledge(updateId: string) {
    await fetch('/api/policy-radar/updates', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: updateId, reviewStatus: 'ACKNOWLEDGED' }),
    });
    router.refresh();
  }

  async function handleSweepBlastRadius(updateId: string) {
    setActionBusyId(updateId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/policy-radar/updates/${updateId}/sweep`, { method: 'POST' });
      const data = await res.json();
      if (res.ok) {
        setBlastByPolicy((prev) => ({
          ...prev,
          [updateId]: {
            impactedContracts: data.impactedContracts ?? [],
            matchingTemplates: data.matchingTemplates ?? [],
          },
        }));
      }
    } finally {
      setActionBusyId(null);
    }
  }

  async function handlePreviewTemplatePatch(updateId: string, templateId: string) {
    setActionBusyId(updateId);
    setActionNotice(null);
    try {
      const res = await fetch(`/api/policy-radar/updates/${updateId}/patch-template`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId, apply: false }),
      });
      const data = await res.json();
      if (res.ok) {
        setPatchPreview({
          policyId: updateId,
          templateId,
          templateCode: data.templateCode,
          diff: data.diff,
          provider: data.provider,
        });
      }
    } finally {
      setActionBusyId(null);
    }
  }

  async function handleApplyTemplatePatch() {
    if (!patchPreview) return;
    setActionBusyId(patchPreview.policyId);
    try {
      const res = await fetch(`/api/policy-radar/updates/${patchPreview.policyId}/patch-template`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ templateId: patchPreview.templateId, apply: true }),
      });
      const data = await res.json();
      if (res.ok) {
        setActionNotice(
          `Đã cập nhật mẫu ${data.templateCode} lên v${data.newVersion} và đánh dấu chính sách đã áp dụng!`,
        );
        setPatchPreview(null);
        router.refresh();
      }
    } finally {
      setActionBusyId(null);
    }
  }

  const pagedUpdates = paginateItems(filteredUpdates, updatesPage, updatesPageSize);
  const pagedSources = paginateItems(sources, sourcesPage, sourcesPageSize);

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <Radar className="h-6 w-6 text-blue-600" />
            <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
              HR Policy Radar — Giám sát Chính sách Lao động & BHXH
            </h1>
          </div>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Quét RSS/HTML từ nguồn chính thống, chống trùng SHA-256, Gemini AI phân tích tác động mẫu HĐLĐ và gửi thông báo kèm link đối chiếu cho HR & Giám đốc.
          </p>
        </div>

        <button
          type="button"
          disabled={scanning}
          onClick={handleRunScan}
          data-testid="policy-radar-scan-btn"
          className="inline-flex min-h-[42px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 disabled:opacity-60"
        >
          <RefreshCw className={`h-4 w-4 ${scanning ? 'animate-spin' : ''}`} />
          {scanning ? 'Đang quét RSS/HTML...' : 'Quét nguồn chính sách ngay'}
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-300">
          {errorMsg}
        </div>
      )}

      {scanSummary && (
        <div className="rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4 text-xs space-y-1">
          <p className="font-bold text-emerald-800 dark:text-emerald-300">
            Kết quả quét vừa xong: Đã quét {scanSummary.sourcesScanned} nguồn · Phân tích{' '}
            {scanSummary.itemsParsed} tin liên quan · Thêm mới {scanSummary.createdUpdates} bản tin ·
            Bỏ qua trùng SHA-256: {scanSummary.skippedDuplicates} · Đã gửi{' '}
            {scanSummary.notificationsSent} thông báo (HR & Giám đốc).
          </p>
          {scanSummary.errors.length > 0 && (
            <p className="text-amber-700 dark:text-amber-300">
              Lưu ý nguồn lỗi/chặn bot: {scanSummary.errors.map((e) => `${e.sourceName} (${e.message})`).join('; ')}
            </p>
          )}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-2 border-b border-[var(--border-color)] pb-2">
        <button
          type="button"
          onClick={() => setTab('updates')}
          className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'updates'
              ? 'bg-blue-900 text-white dark:bg-blue-600'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
          }`}
        >
          Cảnh báo tác động HĐLĐ ({updates.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('sources')}
          data-testid="tab-policy-sources"
          className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-semibold transition ${
            tab === 'sources'
              ? 'bg-blue-900 text-white dark:bg-blue-600'
              : 'text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
          }`}
        >
          Nguồn chính thống ({sources.length})
        </button>
      </div>

      {tab === 'updates' ? (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {(['ALL', 'HIGH', 'MEDIUM', 'LOW'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => {
                  setImpactFilter(lvl);
                  setUpdatesPage(1);
                }}
                className={`min-h-[36px] cursor-pointer rounded-xl border px-3 text-xs font-semibold ${
                  impactFilter === lvl
                    ? 'border-blue-600 bg-blue-900 text-white dark:bg-blue-600'
                    : 'border-[var(--border-color)] bg-[var(--bg-card)] text-[var(--text-secondary)]'
                }`}
              >
                {lvl === 'ALL' ? 'Tất cả mức độ' : `Tác động ${lvl}`}
              </button>
            ))}
          </div>

          <div className="space-y-3">
            {pagedUpdates.items.map((u) => {
              const highlighted = highlightId === u.id;
              return (
                <div
                  key={u.id}
                  className={`rounded-2xl border bg-[var(--bg-card)] p-5 space-y-3 ${
                    highlighted
                      ? 'border-blue-500 ring-2 ring-blue-500/30'
                      : 'border-[var(--border-color)]'
                  }`}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold ${
                          u.impactLevel === 'HIGH'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-400'
                            : u.impactLevel === 'MEDIUM'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-blue-500/15 text-blue-700 dark:text-blue-300'
                        }`}
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Tác động {u.impactLevel}
                      </span>
                      <span className="text-xs font-semibold text-[var(--text-secondary)]">
                        {u.source.authority}
                      </span>
                      <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-semibold">
                        {u.reviewStatus === 'APPLIED_TO_TEMPLATE'
                          ? 'Đã cập nhật Mẫu HĐ'
                          : u.reviewStatus === 'ACKNOWLEDGED'
                            ? 'Đã tiếp nhận'
                            : 'Mới phát hiện'}
                      </span>
                    </div>

                    <a
                      href={u.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex min-h-[34px] items-center gap-1 rounded-xl border border-blue-500/30 bg-blue-500/10 px-3 text-xs font-semibold text-blue-700 hover:bg-blue-500/20 dark:text-blue-300"
                    >
                      Đối chiếu nguồn gốc
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </div>

                  <h2 className="text-base font-bold">{u.title}</h2>
                  <p className="text-xs text-[var(--text-secondary)]">{u.rawSummary}</p>

                  {u.aiAnalysis && (
                    <div className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3.5 space-y-2 text-xs">
                      <div className="flex items-center gap-1.5 font-bold text-blue-800 dark:text-blue-300">
                        <Bot className="h-4 w-4" />
                        Phân tích tác động mẫu HĐLĐ ({u.aiAnalysis.provider === 'gemini' ? 'Gemini AI' : 'Rule Engine'})
                      </div>
                      <p>{u.aiAnalysis.summary}</p>
                      <p className="font-medium text-emerald-700 dark:text-emerald-300">
                        Gợi ý chỉnh sửa mẫu HĐLĐ: {u.aiAnalysis.recommendedClauseChanges}
                      </p>
                      <div className="flex flex-wrap gap-1.5 pt-1">
                        {u.affectedClauses.map((cl) => (
                          <span
                            key={cl}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2 py-0.5 text-[11px]"
                          >
                            {cl}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-[var(--text-secondary)]">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      SHA-256 chống trùng: {u.contentHash.slice(0, 18)}...
                    </span>

                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={!hydrated || actionBusyId === u.id}
                        data-testid={`sweep-policy-${u.id}`}
                        onClick={() => handleSweepBlastRadius(u.id)}
                        className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-indigo-400 bg-indigo-50 px-3 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-indigo-950/40 dark:text-indigo-200"
                      >
                        <Sparkles className="h-3.5 w-3.5" />
                        {actionBusyId === u.id ? 'Đang quét...' : 'Quét HĐ bị ảnh hưởng'}
                      </button>
                      {u.reviewStatus === 'NEW' && (
                        <button
                          type="button"
                          onClick={() => handleAcknowledge(u.id)}
                          className="inline-flex min-h-[36px] cursor-pointer items-center gap-1 rounded-xl border border-[var(--border-color)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Đánh dấu đã tiếp nhận
                        </button>
                      )}
                      {actor.role === 'HR' && u.aiAnalysis && (
                        <Link
                          href={`/templates?fromPolicyUpdate=${u.id}&title=${encodeURIComponent(u.title)}&suggestedClause=${encodeURIComponent(u.aiAnalysis.recommendedClauseChanges)}`}
                          className="inline-flex min-h-[36px] items-center gap-1.5 rounded-xl bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
                        >
                          Áp dụng vào Mẫu HĐ →
                        </Link>
                      )}
                    </div>
                  </div>

                  {actionNotice && (
                    <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-800 dark:text-emerald-200">
                      {actionNotice}
                    </div>
                  )}

                  {blastByPolicy[u.id] && (
                    <div
                      data-testid={`blast-result-${u.id}`}
                      className="rounded-xl border border-indigo-300 bg-indigo-50/60 p-3.5 space-y-2.5 text-xs dark:border-indigo-500/40 dark:bg-indigo-950/30"
                    >
                      <p className="font-bold text-indigo-950 dark:text-indigo-100">
                        Phạm vi ảnh hưởng (Blast Radius): {blastByPolicy[u.id].impactedContracts.length} hợp đồng đang hiệu lực / chờ ký
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {blastByPolicy[u.id].impactedContracts.slice(0, 6).map((c) => (
                          <Link
                            key={c.id}
                            href={`/contracts/${c.id}`}
                            className="rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] px-2.5 py-1 text-[11px] font-semibold hover:border-blue-500"
                          >
                            {c.contractCode} · {c.position}
                          </Link>
                        ))}
                      </div>
                      {actor.role === 'HR' && blastByPolicy[u.id].matchingTemplates.length > 0 && (
                        <div className="flex flex-wrap items-center gap-2 border-t border-indigo-200 pt-2 dark:border-indigo-500/30">
                          <span className="font-semibold">AI Patch nhanh vào Mẫu:</span>
                          {blastByPolicy[u.id].matchingTemplates.slice(0, 3).map((tpl) => (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => handlePreviewTemplatePatch(u.id, tpl.id)}
                              className="cursor-pointer rounded-lg bg-violet-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-violet-600"
                            >
                              Patch {tpl.code} (v{tpl.version})
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {patchPreview && patchPreview.policyId === u.id && (
                    <div className="rounded-xl border border-violet-300 bg-[var(--bg-page)] p-3.5 space-y-2 text-xs dark:border-violet-500/40">
                      <p className="font-bold text-violet-900 dark:text-violet-200">
                        AI Patch Preview cho {patchPreview.templateCode} ({patchPreview.diff.clauseTitle})
                      </p>
                      <div className="rounded-lg border border-rose-300 bg-rose-50 p-2 text-[11px] line-through text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                        {patchPreview.diff.beforeContent}
                      </div>
                      <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] font-medium text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100">
                        {patchPreview.diff.afterContent}
                      </div>
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={actionBusyId === u.id}
                          onClick={handleApplyTemplatePatch}
                          className="cursor-pointer rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                        >
                          Áp dụng & Tăng Version Mẫu
                        </button>
                        <button
                          type="button"
                          onClick={() => setPatchPreview(null)}
                          className="cursor-pointer rounded-lg border border-[var(--border-color)] px-3 py-1.5 text-xs font-semibold"
                        >
                          Hủy
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>

          <PaginationBar
            totalItems={filteredUpdates.length}
            currentPage={pagedUpdates.safePage}
            pageSize={updatesPageSize}
            onPageChange={setUpdatesPage}
            onPageSizeChange={(size) => {
              setUpdatesPageSize(size);
              setUpdatesPage(1);
            }}
            itemLabel="cảnh báo chính sách"
          />
        </div>
      ) : (
        <div className="space-y-4">
          <form
            onSubmit={handleAddSource}
            className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:p-5 space-y-3"
          >
            <h2 className="text-sm font-bold">Thêm nguồn chính sách chính thống mới (HTTPS)</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <input
                required
                value={newSource.name}
                onChange={(e) => setNewSource({ ...newSource, name: e.target.value })}
                placeholder="Tên nguồn (VD: Cổng Bộ Lao động - Chính sách mới)"
                data-testid="policy-source-name-input"
                className="min-h-[42px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
              <input
                required
                value={newSource.authority}
                onChange={(e) => setNewSource({ ...newSource, authority: e.target.value })}
                placeholder="Cơ quan ban hành (VD: Bộ Nội vụ / Chính phủ)"
                data-testid="policy-source-authority-input"
                className="min-h-[42px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
              <select
                value={newSource.sourceType}
                onChange={(e) =>
                  setNewSource({ ...newSource, sourceType: e.target.value as 'RSS' | 'HTML' })
                }
                className="min-h-[42px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              >
                <option value="RSS">RSS / Atom XML Feed</option>
                <option value="HTML">Trang HTML Chính thống</option>
              </select>
              <input
                required
                type="url"
                value={newSource.url}
                onChange={(e) => setNewSource({ ...newSource, url: e.target.value })}
                placeholder="https://..."
                data-testid="policy-source-url-input"
                className="min-h-[42px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
              <input
                value={newSource.keywords}
                onChange={(e) => setNewSource({ ...newSource, keywords: e.target.value })}
                placeholder="Từ khóa lọc (phân cách bằng dấu phẩy)"
                className="sm:col-span-2 min-h-[42px] rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div className="flex justify-end">
              <button
                type="submit"
                data-testid="add-policy-source-btn"
                className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white dark:bg-blue-600"
              >
                <Plus className="h-4 w-4" /> Thêm nguồn
              </button>
            </div>
          </form>

          <div className="space-y-3">
            {pagedSources.items.map((src) => (
              <div
                key={src.id}
                className="flex flex-col gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-blue-500/15 px-2 py-0.5 font-mono text-[11px] font-bold text-blue-700 dark:text-blue-300">
                      {src.sourceType}
                    </span>
                    <span className="text-sm font-bold">{src.name}</span>
                    <span className="text-xs text-[var(--text-secondary)]">· {src.authority}</span>
                  </div>
                  <p className="truncate font-mono text-xs text-blue-600 dark:text-blue-400">
                    {src.url}
                  </p>
                  <p className="text-[11px] text-[var(--text-secondary)]">
                    Quét gần nhất:{' '}
                    {src.lastScannedAt
                      ? src.lastScannedAt.replace('T', ' ').slice(0, 19)
                      : 'Chưa quét'}{' '}
                    · Số bản tin: {src.updatesCount}
                    {src.lastError ? ` · Lỗi: ${src.lastError}` : ''}
                  </p>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => handleToggleSource(src)}
                    className={`min-h-[36px] cursor-pointer rounded-xl border px-3 text-xs font-semibold ${
                      src.isActive
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300'
                        : 'border-[var(--border-color)] text-[var(--text-secondary)]'
                    }`}
                  >
                    {src.isActive ? 'Đang bật' : 'Đang tắt'}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteSource(src.id)}
                    aria-label="Xóa nguồn"
                    className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-xl border border-[var(--border-color)] text-rose-500 hover:bg-rose-500/10"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>

          <PaginationBar
            totalItems={sources.length}
            currentPage={pagedSources.safePage}
            pageSize={sourcesPageSize}
            onPageChange={setSourcesPage}
            onPageSizeChange={(size) => {
              setSourcesPageSize(size);
              setSourcesPage(1);
            }}
            itemLabel="nguồn chính thống"
          />
        </div>
      )}
    </div>
  );
}
