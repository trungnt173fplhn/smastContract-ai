'use client';

import { useEffect, useState } from 'react';
import { CheckCircle2, Sparkles } from 'lucide-react';
import type { EmployeePlainDigest } from '@/modules/contracts/contract-ai-copilot';

export function EmployeePlainDigestCard({ contractId }: { contractId: string }) {
  const [digest, setDigest] = useState<EmployeePlainDigest | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/contracts/${contractId}/employee-digest`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.digest) {
          setDigest(data.digest as EmployeePlainDigest);
        }
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [contractId]);

  if (!digest) return null;

  return (
    <div
      data-testid="employee-digest-card"
      className="rounded-2xl border border-teal-300 bg-teal-50/70 p-4 space-y-2.5 dark:border-teal-500/40 dark:bg-teal-950/30"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-teal-700 dark:text-teal-300" />
          <h2 className="text-sm font-bold text-teal-950 dark:text-teal-100">
            AI Giải thích Quyền lợi Dễ hiểu (Trước khi Ký)
          </h2>
        </div>
        <span className="rounded-full bg-teal-600/15 px-2 py-0.5 text-[10px] font-bold text-teal-800 dark:text-teal-200">
          {digest.provider === 'gemini' ? 'Gemini AI' : 'Rule Engine'}
        </span>
      </div>
      <p className="text-xs font-semibold text-teal-900 dark:text-teal-200">{digest.headline}</p>
      <ul className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
        {digest.bulletPoints.map((pt, i) => (
          <li key={i} className="flex items-start gap-1.5">
            <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
            <span>{pt}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
