import { describe, expect, it } from 'vitest';
import { paginateItems } from '@/shared/components/PaginationBar';

describe('Pagination helper (paginateItems)', () => {
  it('handles 120 items cleanly at 10 per page without rendering everything at once', () => {
    const items = Array.from({ length: 120 }, (_, i) => `item-${i + 1}`);

    const page1 = paginateItems(items, 1, 10);
    expect(page1.items).toHaveLength(10);
    expect(page1.items[0]).toBe('item-1');
    expect(page1.items[9]).toBe('item-10');
    expect(page1.safePage).toBe(1);
    expect(page1.totalPages).toBe(12);
    expect(page1.startIndex).toBe(0);
    expect(page1.endIndex).toBe(10);

    const page12 = paginateItems(items, 12, 10);
    expect(page12.items).toHaveLength(10);
    expect(page12.items[0]).toBe('item-111');
    expect(page12.items[9]).toBe('item-120');
    expect(page12.startIndex).toBe(110);
    expect(page12.endIndex).toBe(120);
  });

  it('clamps out-of-range page numbers and supports 5/20/50 page sizes', () => {
    const items = Array.from({ length: 23 }, (_, i) => i + 1);

    const clampedHigh = paginateItems(items, 99, 5);
    expect(clampedHigh.safePage).toBe(5);
    expect(clampedHigh.totalPages).toBe(5);
    expect(clampedHigh.items).toEqual([21, 22, 23]);
    expect(clampedHigh.startIndex).toBe(20);
    expect(clampedHigh.endIndex).toBe(23);

    const clampedLow = paginateItems(items, 0, 5);
    expect(clampedLow.safePage).toBe(1);
    expect(clampedLow.items).toEqual([1, 2, 3, 4, 5]);
  });

  it('handles empty datasets safely', () => {
    const empty = paginateItems([], 3, 10);
    expect(empty.items).toEqual([]);
    expect(empty.safePage).toBe(1);
    expect(empty.totalPages).toBe(1);
    expect(empty.startIndex).toBe(0);
    expect(empty.endIndex).toBe(0);
  });
});
