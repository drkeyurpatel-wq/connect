import { describe, expect, it } from 'vitest';
import { firstOpen, opensWith, visitKind, type Day } from '@/lib/doctor-day';

const day = (o: { opd?: { id: string; status: string; advised?: boolean }[]; expected?: string[]; you?: string[] }) => ({ opd: (o.opd ?? []).map((v) => ({ advised: false, ...v })), expected: (o.expected ?? []).map((id) => ({ id })), you: { rows: (o.you ?? []).map((id) => ({ id })) } }) as unknown as Day;

describe('what stands in the middle of the doctor\'s day', () => {
  it('the patient in the room, else the next one waiting, else the next booking', () => {
    expect(firstOpen(day({ opd: [{ id: '1', status: 'waiting' }, { id: '2', status: 'in_consult' }] }))).toBe('opd:2'); expect(firstOpen(day({ opd: [{ id: '3', status: 'consult_done', advised: true }, { id: '1', status: 'vitals_done' }] }))).toBe('opd:1'); expect(firstOpen(day({ expected: ['a'], you: ['task:r'] }))).toBe('appointment:a');
  });
  it('with nobody in the OPD, a report to see opens as a report and not as a visit', () => {
    expect(opensWith(day({ you: ['task:r', 'task:q'] }), null)).toEqual({ visit: null, beside: 'task:r' }); expect(opensWith(day({ you: ['task:r'] }), 'order:x')).toEqual({ visit: null, beside: 'order:x' });
  });
  it('what was asked for opens over the visit, and a visit that was asked for takes its place', () => {
    const d = day({ opd: [{ id: '1', status: 'waiting' }], you: ['task:r'] }); expect(opensWith(d, 'task:r')).toEqual({ visit: 'opd:1', beside: 'task:r' }); expect(opensWith(d, 'opd:9')).toEqual({ visit: 'opd:9', beside: null }); expect(opensWith(d, null)).toEqual({ visit: 'opd:1', beside: null });
  });
  it('an empty day opens nothing', () => { expect(opensWith(day({}), null)).toEqual({ visit: null, beside: null }); expect(visitKind('stay:1')).toBe(false); expect(visitKind('opd:1')).toBe(true); });
});
