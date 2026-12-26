import { describe, expect, it } from 'vitest';
import { wayLine } from '@/lib/way';

const s = (key: string, done: boolean, more: { late?: boolean; skip?: boolean } = {}) => ({ key, label: key, sub: null, done, ...more }); const states = (l: ReturnType<typeof wayLine>) => l.map((x) => x.state).join(' ');
describe('a short way', () => {
  it('stands at the first stop that has not happened yet', () => {
    expect(states(wayLine([s('enquiry', true), s('call', false, { late: true }), s('booked', false)]))).toBe('done late next'); expect(states(wayLine([s('enquiry', true), s('call', true), s('booked', false)]))).toBe('done done here');
  });
  it('passes over a stop that was left out, and stands nowhere when it is over', () => {
    expect(states(wayLine([s('booked', true), s('sure', false, { skip: true }), s('came', false)]))).toBe('done skip here'); expect(states(wayLine([s('booked', true), s('came', false)], true))).toBe('done next');
  });
});
