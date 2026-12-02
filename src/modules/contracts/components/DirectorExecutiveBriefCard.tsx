'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, RefreshCw, ShieldAlert, Sparkles } from 'lucide-react';
import type { DirectorExecutiveBrief } from '@/modules/contracts/contract-ai-copilot';

export function DirectorExecutiveBriefCard({ contractId }: { contractId: string }) {
  const [brief, setBrief] = useState<DirectorExecutiveBrief | null>(null);
  const [loading, setLoading] = useState(true);

  async function loadBrief() {
    setLoading(true);
    try {
      const res = await fetch(`/api/contracts/${contractId}/executive-brief`);
      if (res.ok) {
        const data = await res.json();
        setBrief(data.brief ?? null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadBrief();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contractId]);

  if (loading && !brief) {
    return (
      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 text-xs text-[var(--text-secondary)]">
        Đang tổng hợp Executive Brief 15 giây bằng AI...
      </div>
    );
  }

  if (!brief) return null;

  const badgeClass =
    brief.decisionSignal === 'HIGH_RISK'
      ? 'border-rose-300 bg-rose-100 text-rose-900 dark:border-rose-500/40 dark:bg-rose-950/60 dark:text-rose-200'
      : brief.decisionSignal === 'REVIEW_CAREFULLY'
        ? 'border-amber-300 bg-amber-100 text-amber-900 dark:border-amber-500/40 dark:bg-amber-950/60 dark:text-amber-200'
        : 'border-emerald-300 bg-emerald-100 text-emerald-900 dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-200';

  const signalText =
    brief.decisionSignal === 'HIGH_RISK'
      ? 'Cảnh báo Rủi ro Cao'
      : brief.decisionSignal === 'REVIEW_CAREFULLY'
        ? 'Nên đối chiếu thêm'
        : 'Khuyến nghị Sẵn sàng Ký';

  return (
    <div
      data-testid="executive-brief-card"
      className="rounded-2xl border border-blue-300 bg-blue-50/60 p-4 space-y-3 dark:border-blue-500/40 dark:bg-blue-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-blue-700 dark:text-blue-300" />
          <h2 className="text-sm font-bold text-blue-950 dark:text-blue-100">
            AI Executive Brief (Tóm tắt Quyết định 15s)
          </h2>
        </div>
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-bold ${badgeClass}`}>
            {signalText}
          </span>
          <button
            type="button"
            disabled={loading}
            onClick={loadBrief}
            aria-label="Làm mới Executive Brief"
            className="inline-flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] hover:bg-[var(--bg-muted)]"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </div>

      <p className="text-xs font-semibold text-slate-900 dark:text-slate-100">{brief.headline}</p>

      <div className="grid grid-cols-2 gap-2">
        {brief.keyMetrics.map((m) => (
          <div
            key={m.label}
            className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-2.5"
          >
            <p className="text-[10px] font-medium text-[var(--text-secondary)]">{m.label}</p>
            <p
              className={`mt-0.5 text-xs font-bold ${
                m.tone === 'warn'
                  ? 'text-rose-700 dark:text-rose-300'
                  : m.tone === 'good'
                    ? 'text-emerald-700 dark:text-emerald-300'
                    : 'text-[var(--text-primary)]'
              }`}
            >
              {m.value}
            </p>
          </div>
        ))}
      </div>

      <div className="space-y-1 text-[11px] text-slate-800 dark:text-slate-200">
        {brief.highlights.map((h, i) => (
          <p key={i} className="flex items-start gap-1.5">
            {brief.decisionSignal === 'HIGH_RISK' ? (
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
            ) : (
              <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
            )}
            <span>{h}</span>
          </p>
        ))}
      </div>

      <p className="text-[10px] text-[var(--text-secondary)]">
        Nguồn: {brief.provider === 'gemini' ? 'Gemini 2.5 Flash' : 'Rule Engine'} · Advisory only — quyết định ký thuộc về Giám đốc.
      </p>
    </div>
  );
}
