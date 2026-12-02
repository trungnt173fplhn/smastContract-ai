'use client';

import { useState } from 'react';
import { FileUp, Sparkles, Wand2, AlertTriangle, CheckCircle2 } from 'lucide-react';
import type { ContractType } from '@prisma/client';
import type { ContractClause } from '@/modules/contracts/contract.domain';

export interface ImportedContractPayload {
  title: string;
  contractType: ContractType;
  position: string;
  workLocation: string;
  baseSalary: number;
  allowance: number;
  workingHours: string;
  startDate: string;
  endDate: string | null;
  clauses: ContractClause[];
  notes: string;
}

const SAMPLE_CONTRACT_TEXT = `HỢP ĐỒNG / PHỤ LỤC TĂNG LƯƠNG NĂM 2026
Chức danh: Senior Software Engineer
Địa điểm làm việc: TP. Hồ Chí Minh / Hybrid
Mức lương cơ bản mới: 36.000.000 VNĐ/tháng
Phụ cấp trách nhiệm: 3.000.000 VNĐ/tháng

Điều 1. Điều chỉnh thu nhập
Từ ngày hiệu lực, mức lương cơ bản của Người lao động được điều chỉnh lên 36.000.000 VNĐ/tháng.

Điều 2. Bảo hiểm xã hội và Phúc lợi
Công ty và Người lao động điều chỉnh căn cứ đóng BHXH, BHYT, BHTN theo mức lương mới đúng quy định Luật BHXH.`;

export function AiImportBox({
  onApplyExtracted,
}: {
  onApplyExtracted: (payload: ImportedContractPayload) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rawText, setRawText] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [riskNotes, setRiskNotes] = useState<string[]>([]);
  const [providerLabel, setProviderLabel] = useState<string | null>(null);

  async function runExtraction(overrideText?: string) {
    setLoading(true);
    setErrorMsg(null);
    setRiskNotes([]);
    try {
      let res: Response;
      if (file && !overrideText) {
        const formData = new FormData();
        formData.append('file', file);
        res = await fetch('/api/contracts/import-ai', { method: 'POST', body: formData });
      } else {
        const textToParse = (overrideText ?? rawText).trim();
        res = await fetch('/api/contracts/import-ai', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ rawText: textToParse }),
        });
      }

      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể bóc tách tài liệu bằng AI');
        return;
      }

      onApplyExtracted(data.extracted);
      setRiskNotes(Array.isArray(data.riskNotes) ? data.riskNotes : []);
      setProviderLabel(data.provider === 'gemini' ? 'Gemini 2.5 Flash' : 'AI Rule Engine');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="rounded-2xl border border-indigo-300 bg-indigo-50/70 p-4 dark:border-indigo-500/40 dark:bg-indigo-950/30">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-2.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-indigo-600 text-white">
            <Wand2 className="h-4 w-4" />
          </div>
          <div>
            <p className="text-xs font-bold text-indigo-950 dark:text-indigo-100">
              AI Bóc tách Hợp đồng từ File (.docx / .pdf / .txt) hoặc Văn bản thô
            </p>
            <p className="text-[11px] text-indigo-900 dark:text-indigo-200/80">
              Tự động nhận diện Loại HĐ (Thử việc / Lao động / Tăng lương), Lương, Điều khoản và điền sẵn form.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          data-testid="toggle-ai-import-btn"
          className="inline-flex min-h-[36px] shrink-0 cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-600 px-3 text-xs font-semibold text-white hover:bg-indigo-500"
        >
          <Sparkles className="h-3.5 w-3.5" />
          {open ? 'Thu gọn' : 'Nhập bằng AI'}
        </button>
      </div>

      {open && (
        <div className="mt-4 space-y-3 border-t border-indigo-200 pt-3 dark:border-indigo-500/30">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <label className="inline-flex min-h-[38px] cursor-pointer items-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]">
              <FileUp className="h-4 w-4 text-indigo-600" />
              <span>{file ? file.name : 'Chọn file .docx, .txt hoặc .pdf'}</span>
              <input
                type="file"
                accept=".docx,.txt,.md,.pdf"
                className="hidden"
                onChange={(e) => {
                  const picked = e.target.files?.[0] ?? null;
                  setFile(picked);
                }}
              />
            </label>
            <button
              type="button"
              onClick={() => {
                setFile(null);
                setRawText(SAMPLE_CONTRACT_TEXT);
                void runExtraction(SAMPLE_CONTRACT_TEXT);
              }}
              data-testid="ai-import-sample-btn"
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl border border-indigo-400 bg-white px-3 text-xs font-semibold text-indigo-900 hover:bg-indigo-100 dark:border-indigo-500/40 dark:bg-slate-900 dark:text-indigo-200"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Thử nhanh bằng Văn bản mẫu AI
            </button>
          </div>

          <textarea
            rows={4}
            value={rawText}
            onChange={(e) => setRawText(e.target.value)}
            data-testid="ai-import-textarea"
            placeholder="Hoặc dán trực tiếp nội dung hợp đồng cũ / đề xuất tăng lương tại đây..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-card)] p-3 text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={loading || (!file && rawText.trim().length < 20)}
              onClick={() => runExtraction()}
              data-testid="run-ai-import-btn"
              className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-xl bg-indigo-700 px-4 text-xs font-semibold text-white hover:bg-indigo-600 disabled:opacity-60"
            >
              <Wand2 className="h-3.5 w-3.5" />
              {loading ? 'AI đang bóc tách...' : 'Bóc tách & Điền Form'}
            </button>
            {providerLabel && (
              <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-700 dark:text-emerald-300">
                <CheckCircle2 className="h-3.5 w-3.5" />
                Đã điền dữ liệu ({providerLabel})
              </span>
            )}
          </div>

          {errorMsg && (
            <p className="rounded-lg bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-700 dark:text-rose-300">
              {errorMsg}
            </p>
          )}

          {riskNotes.length > 0 && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-xs text-amber-950 dark:border-amber-500/40 dark:bg-amber-950/40 dark:text-amber-100 space-y-1">
              <p className="flex items-center gap-1.5 font-bold">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-600" />
                Lưu ý kiểm tra từ văn bản vừa nhập:
              </p>
              {riskNotes.map((n, idx) => (
                <p key={idx} className="text-[11px]">
                  • {n}
                </p>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
