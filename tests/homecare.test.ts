import { describe, expect, it } from 'vitest';
import { serviceText, visitDays } from '@/lib/homecare';

describe('home care', () => {
  it('plans the visit days', () => {
    expect(visitDays('2026-12-22', 3, 2)).toEqual(['2026-12-22', '2026-12-24', '2026-12-26']);
    expect(visitDays('2026-12-31', 2, 1)).toEqual(['2026-12-31', '2027-01-01']);
  });
  it('names the care in plain words', () => {
    expect(serviceText(['physio', 'dressing'])).toBe('Physiotherapy, Wound dressing');
  });
});
