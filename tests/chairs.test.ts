import { describe, expect, it } from 'vitest';
import { between, clashDays, clashOn, courseDays, freeForCourse, halfHours, quietest, shift, type Busy } from '@/lib/chairs';
import { lasts } from '@/lib/due';

const CHAIRS = [{ id: 'a', name: 'Chemo 1', kind: 'chemo' }, { id: 'b', name: 'Chemo 2', kind: 'chemo' }, { id: 'c', name: 'Infusion 3', kind: 'infusion' }];
const D = ['2026-12-29', '2027-01-19', '2027-02-09'];

describe('free chairs for a session or a whole course', () => {
  it('offers only a chair and a time that are free on every day of the course', () => {
    const busy: Busy = { a: [{ d: D[0], f: 8, t: 10 }, { d: D[1], f: 10, t: 12 }], b: [{ d: D[2], f: 8, t: 9 }] };
    const got = freeForCourse(CHAIRS, busy, D, 'chemo', 120, 8);
    expect(got.map((x) => [x.chair, x.at, x.clash.length])).toEqual([['b', 9, 0], ['a', 12, 0]]);
  });
  it('says which days are taken when no chair is free on all of them', () => {
    const all = (d: string) => ({ d, f: 7, t: 20 }); const busy: Busy = { a: [all(D[0]), all(D[1])], b: [all(D[2])] };
    const got = freeForCourse(CHAIRS, busy, D, 'chemo', 120, 8);
    expect(got[0]).toMatchObject({ chair: 'b', clash: [D[2]] }); expect(got[1]).toMatchObject({ chair: 'a', clash: [D[0], D[1]] });
  });
  it('takes any chair where the hospital has none of that kind, and nothing after the room shuts', () => {
    expect(freeForCourse(CHAIRS, {}, [D[0]], 'dialysis', 60, 8).map((x) => x.chair)).toEqual(['a', 'b', 'c']);
    expect(freeForCourse(CHAIRS, {}, [D[0]], 'chemo', 240, 16)).toEqual([]); expect(freeForCourse(CHAIRS, {}, [D[0]], 'chemo', 60, 9.1)[0].at).toBe(9.25);
  });
  it('a session may begin the minute the one before ends', () => {
    expect(clashOn([{ from: 8, to: 10 }], 10, 2)).toBeNull(); expect(clashOn([{ from: 8, to: 10 }], 9.75, 1)).toEqual({ from: 8, to: 10 });
    expect(clashDays({ a: [{ d: D[0], f: 8, t: 10 }] }, 'a', D, 10, 2)).toEqual([]); expect(clashDays({ a: [{ d: D[1], f: 8, t: 10.25 }] }, 'a', D, 10, 2)).toEqual([D[1]]);
  });
  it('names the days of a course and marks a Sunday', () => {
    expect(courseDays('2026-12-28', 3, 6)).toEqual([{ day: '2026-12-28', sunday: false }, { day: '2027-01-03', sunday: true }, { day: '2027-01-09', sunday: false }]);
    expect(courseDays('2026-12-28', 99, 1)).toHaveLength(24); expect(shift('2026-12-30', 3)).toBe('2027-01-02'); expect(between('2026-12-30', '2027-01-02')).toBe(3);
  });
});
describe('a quiet time for a health check', () => {
  it('counts who comes in each half hour and offers the emptiest one that is still ahead', () => {
    const rows = halfHours({ '08:00': 2, '08:15': 1, '08:30': 1, '09:45': 3 }, 8, 10);
    expect(rows).toEqual([{ at: '08:00', n: 3 }, { at: '08:30', n: 1 }, { at: '09:00', n: 0 }, { at: '09:30', n: 3 }, { at: '10:00', n: 0 }]);
    expect(quietest(rows)).toBe('09:00'); expect(quietest(rows, '09:10')).toBe('10:00'); expect(quietest(rows, '11:00')).toBeNull();
  });
});
describe('how long something takes', () => {
  it('is written to the minute', () => { expect([45, 60, 75, 120, 135, 0].map(lasts)).toEqual(['45 min', '1 h', '1 h 15 min', '2 h', '2 h 15 min', '0 min']); });
});
