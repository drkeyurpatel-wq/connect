import { describe, expect, it } from 'vitest';
import { HC_STATUS, hcSteps } from '@/lib/healthcheck';

describe('health check steps', () => {
  it('moves along booked, arrived, tests done, reviewed, done', () => {
    expect(hcSteps('booked').map((s) => s.step)).toEqual(['arrived', 'no_show']);
    expect(hcSteps('arrived')[0].step).toBe('tests_done');
    expect(hcSteps('tests_done').map((s) => s.step)).toEqual(['reviewed', 'done']);
    expect(hcSteps('done')).toEqual([]);
  });
  it('names every state', () => {
    for (const s of ['booked', 'arrived', 'tests_done', 'reviewed', 'done', 'no_show', 'cancelled']) expect(HC_STATUS[s].label.length).toBeGreaterThan(3);
  });
});
