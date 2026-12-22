import { describe, expect, it } from 'vitest';
import { GATE_WORDS, slotsText } from '@/lib/visitor';

describe('visitor passes', () => {
  it('writes visiting hours plainly', () => {
    expect(slotsText('10:00-12:00, 17:00-20:00')).toBe('10 am to 12 pm, 5 pm to 8 pm');
    expect(slotsText('11:00-11:30')).toBe('11 am to 11:30 am');
    expect(slotsText(null)).toBe('any time');
  });
  it('has words for every gate result', () => {
    for (const r of ['ok', 'out', 'outside_hours', 'full', 'stopped', 'gone_home', 'ended', 'not_found', 'refused']) expect(GATE_WORDS[r].title.length).toBeGreaterThan(4);
  });
});
