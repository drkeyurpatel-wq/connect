import { describe, expect, it } from 'vitest';
import { atDesk, desksOf, deskText, inTime, stopsOf, type Score } from '@/lib/scoreboard';

const row = (name: string, more: Partial<Score> = {}): Score => ({ id: name, name, desk: null, place: null, n: 0, timed: 0, in_time: 0, before: 0, open: 0, late: 0, stops: {}, ...more });

describe('scoreboard', () => {
  it('counts the share in time only over work that had a target time', () => {
    expect(inTime(row('a', { timed: 8, in_time: 6 }))).toBe(75); expect(inTime(row('b'))).toBeNull();
  });
  it('shows only the places on the line where somebody worked, in the order of the line, and the rest last', () => {
    expect(stopsOf([row('a', { stops: { theatre: 2, other: 1 } }), row('b', { stops: { enquiry: 4, tests: 0 } })]).map((s) => s.key)).toEqual(['enquiry', 'theatre', 'other']);
  });
  it('counts a person with two desks at both, and says how many when there are too many to read', () => {
    const rows = [row('a', { desk: 'Billing, Front desk' }), row('b', { desk: 'Front desk' }), row('c', { desk: 'A, B, C, D' })];
    expect(desksOf(rows).slice(0, 2)).toEqual([{ value: 'Front desk', label: 'Front desk', n: 2 }, { value: 'A', label: 'A', n: 1 }]);
    expect(atDesk(rows, 'Front desk').map((r) => r.name)).toEqual(['a', 'b']); expect(atDesk(rows, '')).toHaveLength(3); expect(deskText(rows[2])).toBe('4 desks'); expect(deskText(rows[0])).toBe('Billing, Front desk');
  });
});
