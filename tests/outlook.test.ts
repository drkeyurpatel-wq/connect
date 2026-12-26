import { describe, expect, it } from 'vitest';
import { busiest, flatten, offWords, roundTop, type Outlook } from '@/lib/outlook';

const day = (mid: number | null, booked = 0) => ({ mid, low: mid === null ? null : mid - 1, high: mid === null ? null : mid + 2, booked, places: null });
const week = { next: 10, last: 9, booked: 2 };
const D: Outlook = { day: '2026-12-26', days: [{ on: '2026-12-27', opd: { ...day(12, 3), places: 40 }, admitted: day(2), operated: day(null) }], off: { opd: 12, operated: 30 }, weeks: 7, week: { opd: week, admitted: week, operated: week }, hospitals: [{ id: 'a', name: 'Health1 Shilaj', places: 200, opd: week, admitted: { next: null, last: 1, booked: 0 }, operated: week }], areas: [{ id: 's', name: 'Cardiology', week: 20, places: 40, booked: 5 }] };

describe('the next two weeks', () => {
  it('puts a round, even number above the highest bar', () => {
    expect([0, 3, 4, 7, 12, 14, 31, 79, 248, 357, 1200].map(roundTop)).toEqual([4, 4, 4, 8, 16, 16, 40, 80, 300, 400, 1500]);
    for (let v = 1; v < 2000; v += 7) { const t = roundTop(v); expect(t).toBeGreaterThanOrEqual(v); expect(t % 2).toBe(0); expect(t).toBeLessThanOrEqual(Math.max(4, v * 1.7)); }
  });
  it('names the busiest day, and none when nothing is known', () => { expect(busiest([day(3), day(9), day(9), day(null)])).toBe(1); expect(busiest([day(null), day(null)])).toBeNull(); });
  it('says how far off it was, only for what could be checked', () => {
    expect(offWords(D.off)).toBe('OPD visits by 12% and operations by 30%'); expect(offWords({ opd: 5, admitted: 6, operated: 7 })).toBe('OPD visits by 5%, admissions by 6% and operations by 7%'); expect(offWords({ opd: null })).toBeNull(); expect(offWords({ opd: 0 })).toBe('OPD visits by 0%');
  });
  it('gives plain rows for the download', () => {
    expect(flatten(D, 'days')).toEqual([{ on: '2026-12-27', opd_mid: 12, opd_low: 11, opd_high: 14, opd_booked: 3, places: 40, admitted_mid: 2, admitted_low: 1, admitted_high: 4, admitted_booked: 0, operated_mid: null, operated_low: null, operated_high: null, operated_booked: 0 }]);
    expect(flatten(D, 'hospitals')[0]).toMatchObject({ name: 'Health1 Shilaj', places: 200, opd_next: 10, admitted_next: null, admitted_last: 1 }); expect(flatten(D, 'areas')[0]).toMatchObject({ name: 'Cardiology', week: 20, places: 40, booked: 5 });
  });
});
