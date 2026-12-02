'use client';

import { useEffect, useState } from 'react';
import { Bot, Send, Sparkles } from 'lucide-react';
import type { Role } from '@prisma/client';
import {
  getSuggestedDashboardPromptsForRole,
  type RoleScopedDashboardAiResult,
} from '@/modules/dashboard/dashboard-ai.types';

export function DashboardAiAnalystBar({ role }: { role: Role }) {
  const suggestions = getSuggestedDashboardPromptsForRole(role);
  const [hydrated, setHydrated] = useState(false);
  const [question, setQuestion] = useState('');
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<RoleScopedDashboardAiResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setHydrated(true);
  }, []);

  async function askAnalyst(qText: string) {
    const trimmed = qText.trim();
    if (trimmed.length < 3 || loading) return;
    setLoading(true);
    setErrorMsg(null);
    setQuestion(trimmed);
    try {
      const res = await fetch('/api/dashboard/ai-analyst', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể phân tích yêu cầu AI');
        return;
      }
      setResult(data as RoleScopedDashboardAiResult);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div
      data-testid="dashboard-ai-analyst"
      className="rounded-2xl border border-indigo-300 bg-indigo-50/60 p-4 space-y-3 dark:border-indigo-500/40 dark:bg-indigo-950/30"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-indigo-950 dark:text-indigo-100">
              AI Trợ lý Điều hành Theo Phân quyền
            </h2>
            <p className="text-[11px] font-medium text-indigo-900 dark:text-indigo-200/80">
              {role === 'EMPLOYEE'
                ? 'Hỏi đáp nhanh về hợp đồng, thu nhập và quyền lợi cá nhân của bạn.'
                : role === 'DEPT_HEAD'
                  ? 'Hỏi nhanh tình hình hợp đồng, tái ký và quỹ lương thuộc phòng ban bạn.'
                  : 'Phân tích nhanh quỹ lương dự kiến, hợp đồng sắp hết hạn và cảnh báo luật.'}
            </p>
          </div>
        </div>
        {result && (
          <span className="rounded-full bg-indigo-600/15 px-2.5 py-0.5 text-[11px] font-bold text-indigo-800 dark:text-indigo-200">
            {result.provider === 'gemini' ? 'Gemini AI' : 'Rule Engine'} · {result.scopeLabel}
          </span>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {suggestions.map((s) => (
          <button
            key={s}
            type="button"
            disabled={loading}
            onClick={() => void askAnalyst(s)}
            className="cursor-pointer rounded-xl border border-indigo-300 bg-white px-2.5 py-1 text-left text-[11px] font-semibold text-indigo-950 transition hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-200 dark:hover:bg-slate-800"
          >
            {s}
          </button>
        ))}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void askAnalyst(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          disabled={!hydrated || loading}
          onChange={(e) => setQuestion(e.target.value)}
          data-testid="dashboard-ai-input"
          placeholder="Nhập câu hỏi phân tích số liệu trong phạm vi quyền của bạn..."
          className="min-h-[40px] flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-xs"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 3}
          data-testid="dashboard-ai-submit-btn"
          className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-4 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {loading ? 'Đang hỏi...' : 'Hỏi AI'}
        </button>
      </form>

      {errorMsg && (
        <p className="rounded-xl bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
          {errorMsg}
        </p>
      )}

      {result && (
        <div
          data-testid="dashboard-ai-answer"
          className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3.5 space-y-2 text-xs"
        >
          <div className="flex items-center gap-1.5 font-bold text-indigo-800 dark:text-indigo-300">
            <Bot className="h-4 w-4" />
            <span>Kết quả phân tích (Advisory Only)</span>
          </div>
          <p className="leading-relaxed whitespace-pre-line">{result.answer}</p>
          {result.highlights.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {result.highlights.map((h, i) => (
                <span
                  key={i}
                  className="rounded-lg bg-[var(--bg-page)] px-2.5 py-1 text-[11px] font-semibold text-[var(--text-secondary)]"
                >
                  {h}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
