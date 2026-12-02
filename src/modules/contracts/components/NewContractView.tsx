'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowLeft, FilePlus2, Plus, Send, Trash2 } from 'lucide-react';
import type { ContractType } from '@prisma/client';
import { getDefaultClauses, type ContractClause } from '@/modules/contracts/contract.domain';
import { AiImportBox, type ImportedContractPayload } from './AiImportBox';

interface EmployeeOption {
  id: string;
  employeeCode: string;
  fullName: string;
  position: string;
  departmentName: string;
  onboardingStatus: string;
}

interface TemplateOption {
  id: string;
  code: string;
  name: string;
  contractType: ContractType;
  version: number;
  defaultWorkLocation: string;
  defaultWorkingHours: string;
  defaultBaseSalary: number;
  defaultAllowance: number;
  clauses: ContractClause[];
}

export function NewContractView({
  employees,
  templates,
  preselectedEmployeeId,
}: {
  employees: EmployeeOption[];
  templates: TemplateOption[];
  preselectedEmployeeId?: string;
}) {
  const initialEmp =
    employees.find((e) => e.id === preselectedEmployeeId) ??
    employees.find((e) => e.onboardingStatus === 'SUBMITTED_FOR_CONTRACT') ??
    employees[0];

  const defaultTpl =
    templates.find((t) => t.contractType === 'FIXED_TERM_12M') ?? templates[0] ?? null;

  const today = new Date().toISOString().slice(0, 10);
  const oneYearLater = new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

  const [employeeId, setEmployeeId] = useState(initialEmp?.id ?? '');
  const [templateId, setTemplateId] = useState<string>(defaultTpl?.id ?? '');
  const [contractType, setContractType] = useState<ContractType>(
    defaultTpl?.contractType ?? 'FIXED_TERM_12M',
  );
  const [title, setTitle] = useState(
    initialEmp ? `Hợp đồng Lao động - ${initialEmp.fullName}` : 'Hợp đồng Lao động mới',
  );
  const [position, setPosition] = useState(initialEmp?.position ?? '');
  const [workLocation, setWorkLocation] = useState(
    defaultTpl?.defaultWorkLocation ?? 'TP. Hồ Chí Minh / Hybrid',
  );
  const [baseSalary, setBaseSalary] = useState(defaultTpl?.defaultBaseSalary ?? 25_000_000);
  const [allowance, setAllowance] = useState(defaultTpl?.defaultAllowance ?? 2_000_000);
  const [workingHours, setWorkingHours] = useState(
    defaultTpl?.defaultWorkingHours ?? '08:30 - 17:30 (Thứ 2 - Thứ 6)',
  );
  const [startDate, setStartDate] = useState(today);
  const [endDate, setEndDate] = useState(oneYearLater);
  const [notes, setNotes] = useState('');
  const [clauses, setClauses] = useState<ContractClause[]>(
    defaultTpl?.clauses.length ? defaultTpl.clauses : getDefaultClauses('FIXED_TERM_12M'),
  );
  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  function handleSelectEmployee(id: string) {
    setEmployeeId(id);
    const emp = employees.find((e) => e.id === id);
    if (emp) {
      setPosition(emp.position);
      setTitle(`Hợp đồng Lao động - ${emp.fullName}`);
    }
  }

  function handleSelectTemplate(id: string) {
    setTemplateId(id);
    const tpl = templates.find((t) => t.id === id);
    if (tpl) {
      setContractType(tpl.contractType);
      setWorkLocation(tpl.defaultWorkLocation);
      setWorkingHours(tpl.defaultWorkingHours);
      setBaseSalary(tpl.defaultBaseSalary);
      setAllowance(tpl.defaultAllowance);
      setClauses(tpl.clauses.length ? tpl.clauses : getDefaultClauses(tpl.contractType));
    }
  }

  function handleApplyImported(payload: ImportedContractPayload) {
    setTemplateId('');
    setTitle(payload.title);
    setContractType(payload.contractType);
    setPosition(payload.position);
    setWorkLocation(payload.workLocation);
    setBaseSalary(payload.baseSalary);
    setAllowance(payload.allowance);
    setWorkingHours(payload.workingHours);
    setStartDate(payload.startDate);
    if (payload.endDate) setEndDate(payload.endDate);
    setClauses(payload.clauses);
    setNotes(payload.notes);
  }

  async function handleSubmit(submitToDirector: boolean) {
    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await fetch('/api/contracts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          employeeId,
          templateId: templateId || null,
          title,
          contractType,
          position,
          workLocation,
          baseSalary: Number(baseSalary),
          allowance: Number(allowance),
          workingHours,
          startDate,
          endDate: contractType === 'INDEFINITE' ? null : endDate,
          clauses,
          notes: notes || null,
          submitToDirector,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể tạo hợp đồng');
        return;
      }
      window.location.assign(`/contracts/${data.contract.id}`);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <div className="flex items-center justify-between gap-3">
        <Link
          href="/contracts"
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Quay lại danh sách hợp đồng
        </Link>
        <Link
          href="/templates"
          className="text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400"
        >
          Quản lý Mẫu Hợp đồng →
        </Link>
      </div>

      <div className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 sm:p-6 space-y-5">
        <div>
          <h1 className="text-xl font-bold">Lập Hợp đồng Lao động Mới (HR)</h1>
          <p className="mt-1 text-xs text-[var(--text-secondary)]">
            Chọn nhân sự và Mẫu hợp đồng chuẩn từ thư viện Template; AI sẽ tự động rà soát rủi ro điều khoản.
          </p>
        </div>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-600 dark:text-rose-300">
            {errorMsg}
          </div>
        )}

        <AiImportBox onApplyExtracted={handleApplyImported} />

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-semibold">Nhân sự ký hợp đồng *</label>
            <select
              value={employeeId}
              onChange={(e) => handleSelectEmployee(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            >
              {employees.map((e) => (
                <option key={e.id} value={e.id}>
                  {e.onboardingStatus === 'SUBMITTED_FOR_CONTRACT' ? '🆕 [Mới khai báo] ' : ''}
                  {e.fullName} ({e.employeeCode}) — {e.departmentName}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Nạp từ Mẫu Hợp đồng (Template)</label>
            <select
              value={templateId}
              onChange={(e) => handleSelectTemplate(e.target.value)}
              data-testid="select-contract-template"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            >
              <option value="">-- Tự soạn thủ công --</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.code} (v{t.version}) — {t.name}
                </option>
              ))}
            </select>
          </div>

          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-semibold">Tiêu đề hợp đồng *</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Loại hợp đồng *</label>
            <select
              value={contractType}
              onChange={(e) => {
                const nextType = e.target.value as ContractType;
                setContractType(nextType);
                if (!templateId) {
                  setClauses(getDefaultClauses(nextType));
                }
              }}
              data-testid="select-contract-type"
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            >
              <option value="PROBATION">Hợp đồng Thử việc</option>
              <option value="FIXED_TERM_12M">Hợp đồng Lao động (12 tháng)</option>
              <option value="FIXED_TERM_24M">Hợp đồng Lao động (24 tháng)</option>
              <option value="INDEFINITE">Hợp đồng Lao động (Không thời hạn)</option>
              <option value="SALARY_INCREASE">Hợp đồng / Phụ lục Tăng lương</option>
              <option value="ADDENDUM">Phụ lục Gia hạn / Điều chỉnh HĐLĐ</option>
            </select>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Chức danh *</label>
            <input
              value={position}
              onChange={(e) => setPosition(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Lương cơ bản (VND) *</label>
            <input
              type="number"
              min={1000000}
              step={500000}
              value={baseSalary}
              onChange={(e) => setBaseSalary(Number(e.target.value))}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Phụ cấp (VND)</label>
            <input
              type="number"
              min={0}
              step={100000}
              value={allowance}
              onChange={(e) => setAllowance(Number(e.target.value))}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Ngày bắt đầu *</label>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          {contractType !== 'INDEFINITE' &&
            contractType !== 'SALARY_INCREASE' &&
            contractType !== 'ADDENDUM' && (
              <div>
                <label className="mb-1 block text-xs font-semibold">Ngày kết thúc *</label>
                <input
                  type="date"
                  value={endDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
            )}

          <div>
            <label className="mb-1 block text-xs font-semibold">Địa điểm làm việc</label>
            <input
              value={workLocation}
              onChange={(e) => setWorkLocation(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold">Thời giờ làm việc</label>
            <input
              value={workingHours}
              onChange={(e) => setWorkingHours(e.target.value)}
              className="min-h-[44px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
            />
          </div>
        </div>

        <div className="space-y-3 border-t border-[var(--border-color)] pt-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold">Điều khoản Hợp đồng</h2>
            <button
              type="button"
              onClick={() =>
                setClauses((prev) => [
                  ...prev,
                  {
                    id: `clause-${prev.length + 1}`,
                    title: `Điều ${prev.length + 1}. Điều khoản bổ sung`,
                    content: '',
                  },
                ])
              }
              className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] px-2.5 py-1 text-xs font-semibold hover:bg-[var(--bg-muted)]"
            >
              <Plus className="h-3.5 w-3.5" /> Thêm điều khoản
            </button>
          </div>
          {clauses.map((c, idx) => (
            <div
              key={c.id}
              className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <input
                  value={c.title}
                  onChange={(e) => {
                    const next = [...clauses];
                    next[idx] = { ...c, title: e.target.value };
                    setClauses(next);
                  }}
                  className="w-full bg-transparent text-xs font-bold outline-none"
                />
                {clauses.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setClauses(clauses.filter((_, i) => i !== idx))}
                    className="cursor-pointer text-rose-500 hover:text-rose-600"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </div>
              <textarea
                rows={2}
                value={c.content}
                onChange={(e) => {
                  const next = [...clauses];
                  next[idx] = { ...c, content: e.target.value };
                  setClauses(next);
                }}
                className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 text-xs outline-none"
              />
            </div>
          ))}
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold">Ghi chú nội bộ (HR / Giám đốc)</label>
          <textarea
            rows={2}
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            placeholder="Ghi chú thêm về gói lương, điều kiện tái ký..."
            className="w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 text-sm"
          />
        </div>

        <div className="flex flex-col gap-2.5 border-t border-[var(--border-color)] pt-4 sm:flex-row sm:justify-end">
          <button
            type="button"
            disabled={submitting || !employeeId}
            onClick={() => handleSubmit(false)}
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-4 text-xs font-semibold hover:bg-[var(--bg-muted)] disabled:opacity-60"
          >
            <FilePlus2 className="h-4 w-4" />
            Lưu Bản Nháp
          </button>
          <button
            type="button"
            disabled={submitting || !employeeId}
            onClick={() => handleSubmit(true)}
            data-testid="submit-new-contract-btn"
            className="inline-flex min-h-[44px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600 disabled:opacity-60"
          >
            <Send className="h-4 w-4" />
            Khóa SHA-256 & Trình Giám đốc Ký số
          </button>
        </div>
      </div>
    </div>
  );
}
