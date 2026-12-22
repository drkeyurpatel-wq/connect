import { describe, expect, it } from 'vitest';
import { inTimePct, periodFor } from '@/lib/scoreboard';

describe('scoreboard', () => {
  it('works out the share in time', () => {
    expect(inTimePct(0, 0)).toBeNull();
    expect(inTimePct(8, 6)).toBe(75);
  });
  it('picks the period', () => {
    expect(periodFor('7', '2026-12-22')).toMatchObject({ from: '2026-12-16', to: '2026-12-22' });
    expect(periodFor('30', '2026-12-22').from).toBe('2026-11-23');
    expect(periodFor('month', '2026-12-22').from).toBe('2026-12-01');
  });
});
