import { describe, expect, it } from 'vitest';
import { startTimes } from '@/lib/ot';

const open = { opens: 8, closes: 20, at: null, soon: null, anyHour: false };

describe('the times an operation can start at', () => {
  it('a planned operation starts while the theatre is open', () => { const t = startTimes(open); expect([t[0], t.at(-1), t.length]).toEqual([8, 19.75, 48]); });
  it('on the day itself nothing starts in the past', () => { const t = startTimes({ ...open, soon: 14.25 }); expect([t[0], t.at(-1)]).toEqual([14.25, 19.75]); });
  it('after closing there is no time for a planned operation', () => { expect(startTimes({ ...open, soon: 20.5 })).toEqual([]); });
  it('an emergency starts at any hour, also at night and before the theatre opens', () => {
    expect(startTimes({ ...open, soon: 21.25, anyHour: true })[0]).toBe(21.25); expect(startTimes({ ...open, soon: 3, anyHour: true })[0]).toBe(3);
    const tomorrow = startTimes({ ...open, anyHour: true }); expect([tomorrow[0], tomorrow.at(-1)]).toEqual([0, 23.75]);
  });
  it('the time that is chosen already stays in the list, also when it is past or outside the hours', () => {
    expect(startTimes({ ...open, at: 9, soon: 14 })[0]).toBe(9); expect(startTimes({ ...open, at: 21 }).at(-1)).toBe(21); expect(startTimes({ ...open, at: 6.5 })[0]).toBe(6.5);
  });
});
