import { describe, expect, it } from 'vitest';
import { daysOf, heat, share, standsOut, type Overview } from '@/lib/leaks';

const link = (l: string, total: number, done: number, open: number, lost: number) => ({ link: l, total, done, open, lost, elsewhere: 0, open_money: null, lost_money: null, reasons: [], weeks: [] });
const base: Overview = {
  from: '2026-11-27', to: '2026-12-26', step: 5, money: true, reasons: [], surgeons: [], links: [link('surgery', 200, 120, 20, 60), link('enquiry', 1000, 600, 0, 400)],
  hospitals: [{ id: 'a', name: 'A', lost_money: 4_000_000, links: { surgery: [100, 50, 10, 40], enquiry: [500, 300, 0, 200] } }, { id: 'b', name: 'B', lost_money: 2_000_000, links: { surgery: [100, 70, 10, 20], enquiry: [500, 300, 0, 200] } }],
  doctors: [{ id: 'd1', name: 'Dr One', place: 'A', link: 'surgery', total: 20, lost: 12, lost_money: 1_200_000 }, { id: 'd2', name: 'Dr Two', place: 'A', link: 'surgery', total: 10, lost: 4, lost_money: 400_000 }],
};

describe('where we lose patients', () => {
  it('names a hospital only when it loses clearly more than all together, and says how many that is', () => {
    const { hospitals, doctors } = standsOut(base);
    expect(hospitals.map((o) => [o.who, o.link, o.lost, o.usual, o.more, o.money])).toEqual([['A', 'surgery', 40, 30, 10, 1_000_000]]);
    expect(doctors.map((o) => [o.who, o.more])).toEqual([['Dr One', 6]]);
  });
  it('compares hospitals only when there is more than one', () => { expect(standsOut({ ...base, hospitals: [base.hospitals[0]] }).hospitals).toEqual([]); });
  it('does not colour a difference of one point', () => { expect(heat(18, 17)).toBe(0); expect(heat(10, 30)).toBe(0); expect(heat(20, 18)).toBeCloseTo(0.1); expect(heat(60, 20)).toBe(1); });
  it('knows the days of a bar', () => {
    expect(daysOf(0, 5, '2026-12-26', '2026-11-27')).toEqual({ from: '2026-12-22', to: '2026-12-26' }); expect(daysOf(5, 5, '2026-12-26', '2026-11-27')).toEqual({ from: '2026-11-27', to: '2026-12-01' });
    expect(daysOf(12, 7, '2026-12-26', '2026-09-28')).toEqual({ from: '2026-09-28', to: '2026-10-03' });
  });
  it('never rounds somebody away', () => { expect([share(1, 1000), share(999, 1000), share(0, 5), share(5, 5)]).toEqual([1, 99, 0, 100]); });
});
