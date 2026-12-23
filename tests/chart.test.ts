import { describe, expect, it } from 'vitest';
import { dayLabel, pct, readRange, topWithOther } from '@/lib/chart';

describe('dashboard charts', () => {
  it('reads the days chosen', () => {
    expect(readRange('7')).toBe(7); expect(readRange('90')).toBe(90); expect(readRange(undefined)).toBe(30); expect(readRange('5000')).toBe(30);
  });
  it('labels days and shares', () => {
    expect(dayLabel('2026-12-22')).toBe('22 Dec');
    expect(pct(1, 3)).toBe(33); expect(pct(5, 0)).toBe(0);
  });
  it('folds a long breakdown into Other, never cycling colours', () => {
    const parts = [9, 8, 7, 6, 5, 4, 3, 2].map((n, i) => ({ label: `P${i}`, n }));
    const out = topWithOther(parts, 6);
    expect(out).toHaveLength(6);
    expect(out[5]).toEqual({ label: 'Other', n: 4 + 3 + 2 });
  });
});
