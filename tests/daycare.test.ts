import { describe, expect, it } from 'vitest';
import { DAYCARE_STATUS, nextSteps } from '@/lib/daycare';

describe('day-care steps', () => {
  it('offers the right next steps for each state', () => {
    expect(nextSteps('booked').map((s) => s.step)).toEqual(['arrived', 'in_chair', 'no_show']);
    expect(nextSteps('in_chair').map((s) => s.step)).toEqual(['done']);
    expect(nextSteps('done')).toEqual([]);
    expect(nextSteps('cancelled')).toEqual([]);
  });
  it('has a plain label for every state the database allows', () => {
    for (const s of ['booked', 'arrived', 'in_chair', 'done', 'no_show', 'cancelled']) expect(DAYCARE_STATUS[s].label.length).toBeGreaterThan(2);
  });
});
