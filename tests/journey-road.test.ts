import { describe, expect, it } from 'vitest';
import { buildRoad, dueText, gapText, nowSummary, type JourneyStep } from '@/lib/journey-road';

const s = (key: string, at: string | null, detail: string | null = null): JourneyStep => ({ key, label: key, at, detail, href: `/x/${key}` });
const meena: JourneyStep[] = [
  s('enquiry', '2026-11-22T04:35:00Z', 'Landing page · campaign: Instagram: knee pain? walk again (demo) · landing page: X'),
  s('first_call', '2026-11-22T04:50:00Z'),
  s('booked', '2026-11-22T04:52:00Z', 'New visit · Dr Arjun Mehta (demo) · 25 Nov, 10:30 am'),
  s('confirmed', '2026-11-24T05:30:00Z'), s('arrived', '2026-11-25T04:45:00Z', 'token 6'),
  s('consult', '2026-11-25T05:30:00Z', 'Tests advised'), s('tests', '2026-11-25T05:30:00Z', 'MRI'),
  s('followup_visit', '2026-11-28T05:20:00Z', 'Dr Arjun Mehta (demo) · 28 Nov'),
  s('surgery_plan', '2026-11-28T06:00:00Z', 'Total knee replacement, right · admission 08 Dec'),
  s('insurance', '2026-12-01T10:30:00Z', 'approved'), s('preop_call', '2026-12-07T11:30:00Z'),
  s('admitted', '2026-12-08T02:30:00Z'), s('ot', '2026-12-08T07:15:00Z', 'Total knee replacement, right · 08 Dec, 10:00 am'),
  s('discharge', '2026-12-12T06:30:00Z'), s('followup', '2026-12-15T06:00:00Z', '2 of 4 done, next due 22 Dec'),
];

describe('journey milestone road', () => {
  it('writes gaps in plain words', () => {
    expect(gapText('2026-01-01T00:00:00Z', '2026-01-01T00:15:00Z')).toBe('15 min');
    expect(gapText('2026-01-01T00:00:00Z', '2026-01-02T00:00:00Z')).toBe('1 day');
    expect(gapText('2026-01-01T00:00:00Z', '2026-01-11T00:00:00Z')).toBe('10 days');
  });
  it('folds 15 steps into 5 landmarks with one headline each', () => {
    const road = buildRoad(meena);
    expect(road.map((m) => m.key)).toEqual(['found', 'opd', 'plan', 'stay', 'recovery']);
    expect(road[0].headline).toBe('Instagram: knee pain? walk again');
    expect(road[0].line).toBe('Called back in 15 min');
    expect(road[1].line).toBe('2 visits · Tests advised');
    expect(road[2].headline).toBe('Total knee replacement, right');
    expect(road[3].headline).toBe('4-day stay');
    expect(road[4].state).toBe('now');
    expect(road.slice(0, 4).every((m) => m.state === 'done')).toBe(true);
    expect(road[3].gapBefore).toBe('10 days');
    expect(road[3].line).toBe('Operation on 8 Dec');
    expect(road[4].headline).toBe('2 of 4 calls done');
  });
  it('a fresh enquiry is at the first landmark', () => {
    const road = buildRoad([s('enquiry', '2026-12-22T10:00:00Z', 'Landing page'), s('first_call', null), s('booked', null)]);
    expect(road[0].state).toBe('now'); expect(road[1].state).toBe('ahead');
    expect(road[0].line).toBe('Not called yet');
    expect(nowSummary([s('enquiry', '2026-12-22T10:00:00Z'), s('first_call', null)], road).next?.key).toBe('first_call');
  });
  it('says when the next call is late', () => {
    const now = Date.parse('2026-12-23T06:00:00Z');
    expect(dueText('2 of 4 done, next due 22 Dec', now)).toBe('Next call 1 day late (was due 22 Dec)');
    expect(dueText('2 of 4 done, next due 23 Dec', now)).toBe('Next call due today');
    expect(dueText('2 of 4 done, next due 30 Dec', now)).toBe('Next call due 30 Dec');
    expect(dueText('4 of 4 done', now)).toBeNull();
  });
});
