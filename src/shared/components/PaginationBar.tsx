'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';

export function paginateItems<T>(
  items: T[],
  currentPage: number,
  pageSize: number,
): {
  items: T[];
  safePage: number;
  totalPages: number;
  startIndex: number;
  endIndex: number;
} {
  const safeSize = Math.max(1, pageSize);
  const totalPages = Math.max(1, Math.ceil(items.length / safeSize));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const startIndex = (safePage - 1) * safeSize;
  const endIndex = Math.min(startIndex + safeSize, items.length);
  return {
    items: items.slice(startIndex, endIndex),
    safePage,
    totalPages,
    startIndex,
    endIndex,
  };
}

function buildPageNumbers(safePage: number, totalPages: number): Array<number | 'ellipsis'> {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }
  const pages: Array<number | 'ellipsis'> = [1];
  const left = Math.max(2, safePage - 1);
  const right = Math.min(totalPages - 1, safePage + 1);
  if (left > 2) pages.push('ellipsis');
  for (let p = left; p <= right; p += 1) pages.push(p);
  if (right < totalPages - 1) pages.push('ellipsis');
  pages.push(totalPages);
  return pages;
}

export function PaginationBar({
  totalItems,
  currentPage,
  pageSize,
  onPageChange,
  onPageSizeChange,
  pageSizeOptions = [5, 10, 20, 50],
  itemLabel = 'bản ghi',
}: {
  totalItems: number;
  currentPage: number;
  pageSize: number;
  onPageChange: (page: number) => void;
  onPageSizeChange: (size: number) => void;
  pageSizeOptions?: number[];
  itemLabel?: string;
}) {
  if (totalItems === 0) return null;

  const totalPages = Math.max(1, Math.ceil(totalItems / Math.max(1, pageSize)));
  const safePage = Math.min(Math.max(1, currentPage), totalPages);
  const from = (safePage - 1) * pageSize + 1;
  const to = Math.min(safePage * pageSize, totalItems);
  const pageNumbers = buildPageNumbers(safePage, totalPages);

  return (
    <div
      data-testid="pagination-bar"
      className="flex flex-col gap-3 rounded-2xl border border-[var(--border-color)] bg-[var(--bg-card)] px-4 py-3 text-xs sm:flex-row sm:items-center sm:justify-between"
    >
      <div className="flex flex-wrap items-center gap-3 text-[var(--text-secondary)]">
        <span>
          Hiển thị <strong className="text-[var(--text-primary)]">{from}</strong>–
          <strong className="text-[var(--text-primary)]">{to}</strong> trên tổng{' '}
          <strong className="text-[var(--text-primary)]">{totalItems}</strong> {itemLabel}
        </span>

        <label className="inline-flex items-center gap-1.5">
          <span>Mỗi trang:</span>
          <select
            value={pageSize}
            aria-label="Số dòng mỗi trang"
            data-testid="pagination-size-select"
            onChange={(e) => {
              onPageSizeChange(Number(e.target.value));
              onPageChange(1);
            }}
            className="min-h-[32px] rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2 text-xs font-semibold text-[var(--text-primary)]"
          >
            {pageSizeOptions.map((opt) => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-1">
        <button
          type="button"
          disabled={safePage <= 1}
          onClick={() => onPageChange(safePage - 1)}
          aria-label="Trang trước"
          data-testid="pagination-prev-btn"
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          Trước
        </button>

        {pageNumbers.map((item, idx) =>
          item === 'ellipsis' ? (
            <span key={`el-${idx}`} className="px-1.5 text-[var(--text-secondary)]">
              …
            </span>
          ) : (
            <button
              key={item}
              type="button"
              onClick={() => onPageChange(item)}
              aria-current={item === safePage ? 'page' : undefined}
              data-testid={`pagination-page-${item}`}
              className={`min-h-[34px] min-w-[34px] cursor-pointer rounded-lg border px-2 font-semibold transition ${
                item === safePage
                  ? 'border-blue-600 bg-blue-900 text-white dark:bg-blue-600'
                  : 'border-[var(--border-color)] bg-[var(--bg-page)] text-[var(--text-secondary)] hover:bg-[var(--bg-muted)]'
              }`}
            >
              {item}
            </button>
          ),
        )}

        <button
          type="button"
          disabled={safePage >= totalPages}
          onClick={() => onPageChange(safePage + 1)}
          aria-label="Trang sau"
          data-testid="pagination-next-btn"
          className="inline-flex min-h-[34px] cursor-pointer items-center gap-1 rounded-lg border border-[var(--border-color)] bg-[var(--bg-page)] px-2.5 font-semibold text-[var(--text-secondary)] hover:bg-[var(--bg-muted)] disabled:cursor-not-allowed disabled:opacity-45"
        >
          Sau
          <ChevronRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </div>
  );
}
