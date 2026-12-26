import { describe, expect, it } from 'vitest';
import { dayWord, dueOf, plannedDay } from '@/lib/due';

const now = Date.parse('2026-12-26T09:47:00Z'); // 26 Dec, 3:17 pm in India

describe('when a step is due', () => {
  it('a step with only a day is due on that day, not on the midnight it becomes late', () => {
    expect(dayWord(plannedDay('2026-12-26T18:30:00Z')!, now)).toBe('today');
    expect(dayWord(plannedDay('2026-12-27T18:30:00Z')!, now)).toBe('tomorrow');
    expect(dayWord(plannedDay('2026-12-28T18:30:00+00:00')!, now)).toBe('28 Dec');
  });
  it('a step with a time is left as it is', () => {
    expect(plannedDay('2026-12-26T12:30:00Z')).toBeNull(); expect(plannedDay(null)).toBeNull(); expect(plannedDay('no date')).toBeNull();
    expect(dueOf('2026-12-26T12:30:00Z', null, now)).toEqual({ tone: 'ok', word: 'By', time: '6:00 pm' });
    expect(dueOf('2026-12-26T06:47:00Z', null, now)).toEqual({ tone: 'late', word: 'Late by', time: '3 h' });
  });
});
