import { describe, expect, it } from 'vitest';
import { alertHref, alertWords, CAME_BY, cameBy, minutesTo } from '@/lib/coming';
import { answersFor, EMERGENCY, type Card } from '@/lib/answers';
import { nextMoves, whereNow, type ChartData } from '@/lib/patient-chart';

describe('an emergency on its way', () => {
  it('counts the minutes, and below zero when the time is over', () => {
    const now = Date.parse('2026-12-28T08:00:00Z'); expect(minutesTo('2026-12-28T08:20:20Z', now)).toBe(20); expect(minutesTo('2026-12-28T07:52:00Z', now)).toBe(-8);
  });
  it('the red line leads to the doctor and the bed, every other one to the step in the list', () => {
    expect(alertHref({ id: 't1', code: 'EMERGENCY_COMING', sid: 'e1' })).toBe('/admissions/direct?coming=e1'); expect(alertHref({ id: 't1', code: 'EMERGENCY_COMING', sid: null })).toBe('/work?open=task:t1'); expect(alertHref({ id: 't1', code: 'CRITICAL_RESULT', sid: null })).toBe('/work?open=task:t1');
  });
  it('keeps the words apart from what the patient said', () => {
    expect(alertWords('Emergency on the way: fall: head')).toEqual({ head: 'Emergency on the way', rest: 'fall: head' }); expect(alertWords('Critical result')).toEqual({ head: 'Critical result', rest: null });
  });
  it('has a word for every way to come that the database keeps', () => { expect(CAME_BY.map(([k]) => k)).toEqual(['own', 'ambulance', '108', 'sent']); expect(cameBy('108')).toBe('108'); expect(cameBy(null)).toBeNull(); });
  it('a patient who did not come has answers of their own, with "on the way now" first', () => {
    const card = { task: { code: 'EMERGENCY_MISSED', subject_type: 'emergency_coming' }, person: { id: 'p' } } as unknown as Card; const a = answersFor(card); expect(a.map((x) => x.key)).toEqual(['emergency', 'book', 'declined']); expect(a[0].fields).toEqual(EMERGENCY.fields);
  });
  it('on the chart it goes before everything else', () => {
    const open = [{ id: 'followup:1', kind: 'followup', may: true, risk: 90, reasons: [{ code: 'FAR', points: 6, advice: 'Offer a video visit' }] }, { id: 'emergency:1', kind: 'emergency', may: true, risk: 60, at: '2026-12-28T09:22:00Z', reasons: [{ code: 'EMERGENCY_COMING', points: 60, advice: 'Keep a bed free' }] }];
    const c = { person: {}, facts: { home_since: '2026-12-15' }, open } as unknown as ChartData; expect(nextMoves(c)).toEqual([{ text: 'Keep a bed free', id: 'emergency:1' }]); expect(JSON.stringify(whereNow(c))).toContain('Comes as an emergency'); expect(JSON.stringify(whereNow(c))).toContain('2:52 pm');
  });
});
