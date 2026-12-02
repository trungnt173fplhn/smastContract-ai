'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  CheckCircle2,
  Edit3,
  FileSpreadsheet,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { ContractType } from '@prisma/client';
import type { SessionActor } from '@/core/security/rbac';
import { getContractTypeLabel, getDefaultClauses, type ContractClause } from '@/modules/contracts/contract.domain';
import { PaginationBar, paginateItems } from '@/shared/components/PaginationBar';

export interface TemplateItem {
  id: string;
  code: string;
  name: string;
  contractType: ContractType;
  description: string;
  defaultWorkLocation: string;
  defaultWorkingHours: string;
  defaultBaseSalary: number;
  defaultAllowance: number;
  clauses: ContractClause[];
  version: number;
  isActive: boolean;
  isDefault: boolean;
  updatedAt: string;
}

function formatVnd(v: number) {
  return new Intl.NumberFormat('vi-VN').format(v) + ' ₫';
}

export function TemplatesView({
  actor,
  templates,
  policyBanner,
}: {
  actor: SessionActor;
  templates: TemplateItem[];
  policyBanner?: { policyUpdateId: string; title: string; suggestedClause: string } | null;
}) {
  const router = useRouter();
  const isHr = actor.role === 'HR';
  const [editingId, setEditingId] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const pagedTemplates = paginateItems(templates, page, pageSize);
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [createForm, setCreateForm] = useState({
    code: `TPL-CUSTOM-${templates.length + 1}`,
    name: '',
    contractType: 'FIXED_TERM_12M' as ContractType,
    description: '',
    defaultWorkLocation: 'TP. Hồ Chí Minh / Hybrid',
    defaultWorkingHours: '08:30 - 17:30 (Thứ 2 - Thứ 6)',
    defaultBaseSalary: 25_000_000,
    defaultAllowance: 2_000_000,
    clauses: getDefaultClauses('FIXED_TERM_12M'),
  });

  const [editForm, setEditForm] = useState<{
    name: string;
    description: string;
    defaultWorkLocation: string;
    defaultWorkingHours: string;
    defaultBaseSalary: number;
    defaultAllowance: number;
    isActive: boolean;
    clauses: ContractClause[];
  } | null>(null);

  function startEdit(tpl: TemplateItem) {
    setEditingId(tpl.id);
    const clauses = [...tpl.clauses];
    if (policyBanner && clauses.length > 0) {
      clauses[1] = {
        ...clauses[1],
        content: `${clauses[1].content}\n[Cập nhật theo Policy Radar]: ${policyBanner.suggestedClause}`,
      };
    }
    setEditForm({
      name: tpl.name,
      description: tpl.description,
      defaultWorkLocation: tpl.defaultWorkLocation,
      defaultWorkingHours: tpl.defaultWorkingHours,
      defaultBaseSalary: tpl.defaultBaseSalary,
      defaultAllowance: tpl.defaultAllowance,
      isActive: tpl.isActive,
      clauses,
    });
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch('/api/templates', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(createForm),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể tạo mẫu hợp đồng');
        return;
      }
      setShowCreate(false);
      setFeedback(`Đã tạo mẫu hợp đồng mới ${data.template.code} (v1).`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editingId || !editForm) return;
    setBusy(true);
    setErrorMsg(null);
    setFeedback(null);
    try {
      const res = await fetch(`/api/templates/${editingId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...editForm,
          defaultBaseSalary: Number(editForm.defaultBaseSalary),
          defaultAllowance: Number(editForm.defaultAllowance),
          ...(policyBanner ? { policyUpdateId: policyBanner.policyUpdateId } : {}),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? 'Không thể cập nhật mẫu hợp đồng');
        return;
      }
      setEditingId(null);
      setEditForm(null);
      setFeedback(`Đã cập nhật mẫu ${data.template.code} lên phiên bản v${data.template.version}. Các hợp đồng cũ đã ký không bị ảnh hưởng.`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold tracking-tight sm:text-2xl">
            Quản lý Mẫu Hợp đồng (Contract Templates)
          </h1>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            Chuẩn hóa điều khoản & khung lương mặc định cho từng loại HĐLĐ. Thay đổi mẫu chỉ áp dụng cho hợp đồng mới, bảo toàn hợp đồng đã ký.
          </p>
        </div>

        {isHr && (
          <button
            type="button"
            onClick={() => setShowCreate((v) => !v)}
            data-testid="new-template-btn"
            className="inline-flex min-h-[42px] cursor-pointer items-center justify-center gap-2 rounded-xl bg-blue-900 px-4 text-xs font-semibold text-white hover:bg-blue-800 dark:bg-blue-600"
          >
            <Plus className="h-4 w-4" />
            Tạo Mẫu HĐ mới
          </button>
        )}
      </div>

      {policyBanner && (
        <div className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
            <Sparkles className="h-4 w-4" />
            Đang áp dụng gợi ý từ HR Policy Radar: {policyBanner.title}
          </div>
          <p className="text-[var(--text-secondary)]">
            Gợi ý điều khoản: <strong>{policyBanner.suggestedClause}</strong> — Hãy bấm{' '}
            <strong>Chỉnh sửa</strong> trên mẫu hợp đồng tương ứng để tự động chèn gợi ý và nâng phiên bản mẫu.
          </p>
        </div>
      )}

      {feedback && (
        <div className="flex items-center gap-2 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{feedback}</span>
        </div>
      )}

      {errorMsg && (
        <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs font-medium text-rose-600">
          {errorMsg}
        </div>
      )}

      {showCreate && isHr && (
        <form
          onSubmit={handleCreate}
          className="rounded-2xl border border-blue-500/40 bg-[var(--bg-card)] p-5 space-y-4"
        >
          <h2 className="text-base font-bold">Tạo Mẫu Hợp đồng mới</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold">Mã mẫu *</label>
              <input
                required
                value={createForm.code}
                onChange={(e) => setCreateForm({ ...createForm, code: e.target.value })}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Loại hợp đồng *</label>
              <select
                value={createForm.contractType}
                onChange={(e) => {
                  const t = e.target.value as ContractType;
                  setCreateForm({ ...createForm, contractType: t, clauses: getDefaultClauses(t) });
                }}
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              >
                <option value="PROBATION">Hợp đồng Thử việc</option>
                <option value="FIXED_TERM_12M">Hợp đồng Lao động (12 tháng)</option>
                <option value="FIXED_TERM_24M">Hợp đồng Lao động (24 tháng)</option>
                <option value="INDEFINITE">Hợp đồng Lao động (Không thời hạn)</option>
                <option value="SALARY_INCREASE">Hợp đồng / Phụ lục Tăng lương</option>
                <option value="ADDENDUM">Phụ lục Gia hạn / Điều chỉnh</option>
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Tên mẫu hợp đồng *</label>
              <input
                required
                value={createForm.name}
                onChange={(e) => setCreateForm({ ...createForm, name: e.target.value })}
                placeholder="Ví dụ: Mẫu HĐLĐ Kỹ sư AI 2026"
                data-testid="new-template-name-input"
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="mb-1 block text-xs font-semibold">Mô tả áp dụng *</label>
              <input
                required
                value={createForm.description}
                onChange={(e) => setCreateForm({ ...createForm, description: e.target.value })}
                placeholder="Phạm vi nhân sự áp dụng..."
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Lương cơ bản mặc định (VND)</label>
              <input
                type="number"
                value={createForm.defaultBaseSalary}
                onChange={(e) =>
                  setCreateForm({ ...createForm, defaultBaseSalary: Number(e.target.value) })
                }
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold">Phụ cấp mặc định (VND)</label>
              <input
                type="number"
                value={createForm.defaultAllowance}
                onChange={(e) =>
                  setCreateForm({ ...createForm, defaultAllowance: Number(e.target.value) })
                }
                className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowCreate(false)}
              className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={busy}
              data-testid="save-new-template-btn"
              className="min-h-[40px] cursor-pointer rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white dark:bg-blue-600"
            >
              Lưu Mẫu HĐ
            </button>
          </div>
        </form>
      )}

      {/* Templates Grid */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {pagedTemplates.items.map((tpl) => (
          <div
            key={tpl.id}
            className="rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 space-y-3"
          >
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1 font-mono text-xs font-bold text-blue-700 dark:text-blue-400">
                    <FileSpreadsheet className="h-3.5 w-3.5" />
                    {tpl.code}
                  </span>
                  <span className="rounded-full bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] font-bold">
                    v{tpl.version}
                  </span>
                  <span
                    className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${
                      tpl.isActive
                        ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                        : 'bg-zinc-500/15 text-zinc-500'
                    }`}
                  >
                    {tpl.isActive ? 'Đang hoạt động' : 'Tạm ngưng'}
                  </span>
                </div>
                <h3 className="mt-1.5 text-base font-bold">{tpl.name}</h3>
                <p className="text-xs text-[var(--text-secondary)]">
                  {getContractTypeLabel(tpl.contractType)}
                </p>
              </div>

              {isHr && (
                <button
                  type="button"
                  onClick={() => startEdit(tpl)}
                  data-testid={`edit-template-${tpl.code}`}
                  className="inline-flex min-h-[36px] cursor-pointer items-center gap-1.5 rounded-xl border border-[var(--border-color)] px-3 text-xs font-semibold hover:bg-[var(--bg-muted)]"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                  Chỉnh sửa
                </button>
              )}
            </div>

            <p className="text-xs text-[var(--text-secondary)]">{tpl.description}</p>

            <div className="grid grid-cols-2 gap-2 rounded-xl bg-[var(--bg-page)] p-3 text-xs">
              <div>
                <span className="text-[var(--text-secondary)]">Lương CB gợi ý</span>
                <p className="font-semibold">{formatVnd(tpl.defaultBaseSalary)}</p>
              </div>
              <div>
                <span className="text-[var(--text-secondary)]">Phụ cấp gợi ý</span>
                <p className="font-semibold">{formatVnd(tpl.defaultAllowance)}</p>
              </div>
            </div>

            <div className="space-y-1.5">
              <p className="text-xs font-semibold">Điều khoản chuẩn ({tpl.clauses.length}):</p>
              <div className="space-y-1">
                {tpl.clauses.slice(0, 3).map((c) => (
                  <p key={c.id} className="truncate text-xs text-[var(--text-secondary)]">
                    • {c.title}
                  </p>
                ))}
              </div>
            </div>
          </div>
        ))}
      </div>

      <PaginationBar
        totalItems={templates.length}
        currentPage={pagedTemplates.safePage}
        pageSize={pageSize}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size);
          setPage(1);
        }}
        itemLabel="mẫu hợp đồng"
      />

      {/* Edit Modal */}
      {editingId && editForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-xs">
          <form
            onSubmit={handleSaveEdit}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between border-b border-[var(--border-color)] pb-3">
              <h3 className="text-base font-bold">Chỉnh sửa Mẫu Hợp đồng (Tự động nâng version)</h3>
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setEditForm(null);
                }}
                className="cursor-pointer text-xs font-semibold text-[var(--text-secondary)]"
              >
                Đóng
              </button>
            </div>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs font-semibold">Tên mẫu</label>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Lương CB mặc định</label>
                <input
                  type="number"
                  value={editForm.defaultBaseSalary}
                  onChange={(e) =>
                    setEditForm({ ...editForm, defaultBaseSalary: Number(e.target.value) })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold">Phụ cấp mặc định</label>
                <input
                  type="number"
                  value={editForm.defaultAllowance}
                  onChange={(e) =>
                    setEditForm({ ...editForm, defaultAllowance: Number(e.target.value) })
                  }
                  className="min-h-[42px] w-full rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] px-3 text-sm"
                />
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold">Điều khoản trong mẫu</span>
                <button
                  type="button"
                  onClick={() =>
                    setEditForm({
                      ...editForm,
                      clauses: [
                        ...editForm.clauses,
                        {
                          id: `clause-${editForm.clauses.length + 1}`,
                          title: `Điều ${editForm.clauses.length + 1}. Điều khoản bổ sung`,
                          content: '',
                        },
                      ],
                    })
                  }
                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] px-2 py-1 text-xs font-semibold"
                >
                  <Plus className="h-3 w-3" /> Thêm điều khoản
                </button>
              </div>
              {editForm.clauses.map((c, idx) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-[var(--border-color)] bg-[var(--bg-page)] p-3 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <input
                      value={c.title}
                      onChange={(e) => {
                        const next = [...editForm.clauses];
                        next[idx] = { ...c, title: e.target.value };
                        setEditForm({ ...editForm, clauses: next });
                      }}
                      className="w-full bg-transparent text-xs font-bold outline-none"
                    />
                    {editForm.clauses.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setEditForm({
                            ...editForm,
                            clauses: editForm.clauses.filter((_, i) => i !== idx),
                          })
                        }
                        className="cursor-pointer text-rose-500"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <textarea
                    rows={2}
                    value={c.content}
                    onChange={(e) => {
                      const next = [...editForm.clauses];
                      next[idx] = { ...c, content: e.target.value };
                      setEditForm({ ...editForm, clauses: next });
                    }}
                    className="w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-card)] p-2 text-xs"
                  />
                </div>
              ))}
            </div>

            <div className="flex justify-end gap-2 border-t border-[var(--border-color)] pt-3">
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setEditForm(null);
                }}
                className="min-h-[40px] cursor-pointer rounded-xl border border-[var(--border-color)] px-4 text-xs font-semibold"
              >
                Hủy
              </button>
              <button
                type="submit"
                disabled={busy}
                data-testid="save-template-edit-btn"
                className="min-h-[40px] cursor-pointer rounded-xl bg-blue-900 px-5 text-xs font-semibold text-white dark:bg-blue-600"
              >
                Lưu & Nâng phiên bản Mẫu
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
