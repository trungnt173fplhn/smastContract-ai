'use client';

import { useState } from 'react';
import {
  Bot,
  Check,
  MessageSquare,
  Send,
  Sparkles,
  Wand2,
} from 'lucide-react';
import type {
  AiCopilotAnswer,
  AiRedlineResult,
  AiRedlineSuggestion,
} from '@/modules/contracts/contract-ai-copilot';
import type { ContractClause } from '@/modules/contracts/contract.domain';

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  citations?: string[];
  provider?: string;
}

const QUICK_PROMPTS = [
  'Nghỉ việc trước hạn cần báo trước bao nhiêu ngày?',
  'Tổng thu nhập và căn cứ đóng BHXH hiện tại?',
  'Có chính sách lao động mới nào cần đối chiếu không?',
];

export function AiRedlineAndCopilotPanel({
  contractId,
  canRequestRedline,
  isDraftEditable,
  currentClauses,
  onClausesUpdated,
}: {
  contractId: string;
  canRequestRedline: boolean;
  isDraftEditable: boolean;
  currentClauses: ContractClause[];
  onClausesUpdated: () => void;
}) {
  const [instruction, setInstruction] = useState('');
  const [redlineData, setRedlineData] = useState<AiRedlineResult | null>(null);
  const [redlineLoading, setRedlineLoading] = useState(false);
  const [applyingId, setApplyingId] = useState<string | null>(null);
  const [appliedIds, setAppliedIds] = useState<Record<string, boolean>>({});
  const [redlineMsg, setRedlineMsg] = useState<string | null>(null);

  const [question, setQuestion] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [followUps, setFollowUps] = useState<string[]>(QUICK_PROMPTS);

  async function requestRedlines() {
    setRedlineLoading(true);
    setRedlineMsg(null);
    try {
      const res = await fetch(`/api/contracts/${contractId}/redline`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ instruction: instruction.trim() || undefined }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRedlineMsg(data.error ?? 'Không thể tạo gợi ý AI Redline');
        return;
      }
      setRedlineData(data as AiRedlineResult);
    } finally {
      setRedlineLoading(false);
    }
  }

  async function applySuggestion(s: AiRedlineSuggestion) {
    if (!isDraftEditable) return;
    setApplyingId(s.id);
    setRedlineMsg(null);
    try {
      let nextClauses: ContractClause[];
      if (s.action === 'MODIFY' && s.targetClauseId) {
        const exists = currentClauses.some((c) => c.id === s.targetClauseId);
        nextClauses = exists
          ? currentClauses.map((c) =>
              c.id === s.targetClauseId
                ? { ...c, title: s.clauseTitle, content: s.afterContent }
                : c,
            )
          : [
              ...currentClauses,
              { id: `ai-c-${Date.now()}`, title: s.clauseTitle, content: s.afterContent },
            ];
      } else {
        nextClauses = [
          ...currentClauses,
          { id: `ai-c-${Date.now()}`, title: s.clauseTitle, content: s.afterContent },
        ];
      }

      const res = await fetch(`/api/contracts/${contractId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ clauses: nextClauses }),
      });
      const data = await res.json();
      if (!res.ok) {
        setRedlineMsg(data.error ?? 'Không thể cập nhật điều khoản');
        return;
      }

      setAppliedIds((prev) => ({ ...prev, [s.id]: true }));
      setRedlineMsg(`Đã áp dụng "${s.clauseTitle}" vào bản nháp hợp đồng!`);
      onClausesUpdated();
    } finally {
      setApplyingId(null);
    }
  }

  async function sendCopilotQuestion(qText: string) {
    const trimmed = qText.trim();
    if (trimmed.length < 3 || chatLoading) return;

    const historyPayload = messages.slice(-6).map((m) => ({ role: m.role, content: m.content }));
    setMessages((prev) => [...prev, { role: 'user', content: trimmed }]);
    setQuestion('');
    setChatLoading(true);
    try {
      const res = await fetch(`/api/contracts/${contractId}/copilot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed, history: historyPayload }),
      });
      const data = (await res.json()) as AiCopilotAnswer & { error?: string };
      if (!res.ok) {
        setMessages((prev) => [
          ...prev,
          { role: 'assistant', content: data.error ?? 'Không thể trả lời câu hỏi này.' },
        ]);
        return;
      }
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: data.answer,
          citations: data.citations,
          provider: data.provider === 'gemini' ? 'Gemini 2.5 Flash' : 'Rule Engine',
        },
      ]);
      if (data.suggestedFollowUps?.length) {
        setFollowUps(data.suggestedFollowUps);
      }
    } finally {
      setChatLoading(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* 1. AI Smart Redline */}
      {canRequestRedline && (
        <div
          data-testid="ai-redline-panel"
          className="rounded-2xl border border-violet-300 bg-[var(--bg-card)] p-4 space-y-3 dark:border-violet-500/40"
        >
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Wand2 className="h-4 w-4 text-violet-600 dark:text-violet-400" />
              <h2 className="text-sm font-bold">AI Smart Redline (Đề xuất Sửa 1-Click)</h2>
            </div>
            {redlineData && (
              <span className="rounded-full bg-violet-500/15 px-2 py-0.5 text-[10px] font-bold text-violet-700 dark:text-violet-300">
                {redlineData.provider === 'gemini' ? 'Gemini AI' : 'Rule Engine'}
              </span>
            )}
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              value={instruction}
              onChange={(e) => setInstruction(e.target.value)}
              data-testid="redline-instruction-input"
              placeholder="Yêu cầu thêm (VD: Bổ sung NDA & cập nhật BHXH mới)..."
              className="min-h-[38px] flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs"
            />
            <button
              type="button"
              disabled={redlineLoading}
              onClick={requestRedlines}
              data-testid="generate-redline-btn"
              className="inline-flex min-h-[38px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-violet-700 px-3.5 text-xs font-semibold text-white hover:bg-violet-600 disabled:opacity-60"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {redlineLoading ? 'Đang soạn...' : 'Gợi ý Redline'}
            </button>
          </div>

          {redlineMsg && (
            <p className="rounded-lg bg-emerald-500/10 px-3 py-2 text-xs font-medium text-emerald-700 dark:text-emerald-300">
              {redlineMsg}
            </p>
          )}

          {redlineData && (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--text-secondary)]">{redlineData.summary}</p>
              {redlineData.suggestions.map((s) => (
                <div
                  key={s.id}
                  data-testid={`redline-card-${s.id}`}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-bold text-violet-900 dark:text-violet-200">
                      {s.action === 'ADD' ? '[+ Thêm mới] ' : '[✎ Sửa điều khoản] '}
                      {s.clauseTitle}
                    </span>
                    <span className="rounded-md bg-[var(--bg-card)] px-2 py-0.5 text-[10px] font-semibold text-[var(--text-secondary)]">
                      {s.legalBasis}
                    </span>
                  </div>

                  {s.beforeContent && (
                    <div className="rounded-lg border border-rose-300 bg-rose-50 p-2 text-[11px] text-rose-900 line-through dark:border-rose-500/40 dark:bg-rose-950/40 dark:text-rose-200">
                      {s.beforeContent}
                    </div>
                  )}

                  <div className="rounded-lg border border-emerald-300 bg-emerald-50 p-2 text-[11px] font-medium text-emerald-950 dark:border-emerald-500/40 dark:bg-emerald-950/40 dark:text-emerald-100">
                    {s.afterContent}
                  </div>

                  <p className="text-[11px] text-[var(--text-secondary)]">Lý do: {s.rationale}</p>

                  {isDraftEditable ? (
                    <button
                      type="button"
                      disabled={Boolean(applyingId) || appliedIds[s.id]}
                      onClick={() => applySuggestion(s)}
                      data-testid={`apply-redline-${s.id}`}
                      className="inline-flex min-h-[34px] cursor-pointer items-center gap-1.5 rounded-lg bg-emerald-600 px-3 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-60"
                    >
                      <Check className="h-3.5 w-3.5" />
                      {appliedIds[s.id]
                        ? 'Đã áp dụng vào bản nháp'
                        : applyingId === s.id
                          ? 'Đang lưu...'
                          : 'Áp dụng vào Hợp đồng'}
                    </button>
                  ) : (
                    <p className="text-[10px] italic text-amber-700 dark:text-amber-300">
                      Hợp đồng đã khóa SHA-256/đang hiệu lực — không sửa đè trực tiếp. Vui lòng tạo bản Gia hạn hoặc Phụ lục Tăng lương mới để áp dụng.
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* 2. Smart Contract Copilot Chat */}
      <div
        data-testid="ai-copilot-panel"
        className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-4 space-y-3"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <MessageSquare className="h-4 w-4 text-blue-600" />
            <h2 className="text-sm font-bold">Smart Contract Copilot (Hỏi-Đáp Ngữ cảnh)</h2>
          </div>
          <span className="text-[10px] font-semibold text-[var(--text-secondary)]">Advisory</span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {followUps.map((chip) => (
            <button
              key={chip}
              type="button"
              disabled={chatLoading}
              onClick={() => void sendCopilotQuestion(chip)}
              className="cursor-pointer rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 py-1 text-left text-[11px] font-medium text-[var(--text-secondary)] hover:border-blue-500/40 hover:text-[var(--text-primary)]"
            >
              {chip}
            </button>
          ))}
        </div>

        {messages.length > 0 && (
          <div className="max-h-72 space-y-2 overflow-y-auto rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3">
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`rounded-xl p-2.5 text-xs ${
                  m.role === 'user'
                    ? 'ml-6 bg-blue-900 text-white dark:bg-blue-600'
                    : 'mr-4 border border-[var(--border-color)] bg-[var(--bg-card)]'
                }`}
              >
                {m.role === 'assistant' && (
                  <div className="mb-1 flex items-center gap-1 text-[10px] font-bold text-blue-700 dark:text-blue-300">
                    <Bot className="h-3 w-3" />
                    <span>Copilot ({m.provider ?? 'AI'})</span>
                  </div>
                )}
                <p className="whitespace-pre-line leading-relaxed">{m.content}</p>
                {m.citations && m.citations.length > 0 && (
                  <div className="mt-1.5 flex flex-wrap gap-1">
                    {m.citations.map((c, ci) => (
                      <span
                        key={ci}
                        className="rounded bg-blue-500/10 px-1.5 py-0.5 text-[10px] font-medium text-blue-700 dark:text-blue-300"
                      >
                        {c}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendCopilotQuestion(question);
          }}
          className="flex gap-2"
        >
          <input
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            data-testid="copilot-question-input"
            placeholder="Hỏi về thời hạn báo trước, BHXH, thử việc, phụ lục..."
            className="min-h-[38px] flex-1 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-xs"
          />
          <button
            type="submit"
            disabled={chatLoading || question.trim().length < 3}
            data-testid="copilot-send-btn"
            className="inline-flex min-h-[38px] cursor-pointer items-center justify-center gap-1 rounded-xl bg-blue-900 px-3 text-xs font-semibold text-white hover:bg-blue-800 disabled:opacity-50 dark:bg-blue-600"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </form>
      </div>
    </div>
  );
}
