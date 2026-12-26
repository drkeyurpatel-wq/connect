import { describe, expect, it } from 'vitest';
import type { Facts } from '@/components/hq/StepBox';
import { myTurn } from '@/lib/my-turn';

const theatre = (o: Partial<NonNullable<Facts['theatre']>>): Facts => ({ theatre: { id: 't', status: 'booked', start: '', end: '', room: 'Theatre 1', late: false, implant: null, emergency: false, bed: null, today: true, can: true, reasons: null, ...o } });
const stay = (o: Partial<NonNullable<Facts['stay']>>): Facts => ({ stay: { id: 's', status: 'admitted', bed: 'GW-04', ward: 'General', accepted: true, arrived: '', day: 1, goes_on: null, plan: null, needs: null, fit: false, can_admit: true, can_plan: true, can_fit: true, ...o } });

describe('whether the panel still asks its reader for a step', () => {
  it('in theatre until the patient is out, and only on the day, for those who may', () => {
    for (const status of ['booked', 'sent_for', 'in_ot', 'anaesthesia', 'started', 'ended']) expect(myTurn(theatre({ status }))).toBe(true);
    expect([myTurn(theatre({ status: 'out' })), myTurn(theatre({ today: false })), myTurn(theatre({ can: false }))]).toEqual([false, false, false]);
  });
  it('in the ward: a bed, taking the patient over, the plan for the day', () => {
    expect([myTurn(stay({ status: 'arrived', accepted: false, can_plan: false })), myTurn(stay({ accepted: false, can_plan: false })), myTurn(stay({})), myTurn(stay({ plan: 'Walks today' }))]).toEqual([true, true, true, false]);
    // The admission desk has given the bed; taking over and planning are for the ward.
    expect(myTurn(stay({ accepted: false, can_admit: false, can_plan: false }))).toBe(false);
  });
  it('waiting for somebody else is not a step', () => {
    const q = { id: 'q', status: 'sent', kind: 'preauth', payer: 'Star Health', tpa: null, ref: null, asked: 1, given: null, sent_at: null, query: null, note: null, can: true };
    expect([myTurn({ insurance: q }), myTurn({ insurance: { ...q, status: 'query' } }), myTurn({ insurance: { ...q, status: 'to_send', can: false } })]).toEqual([false, true, false]);
    expect(myTurn({ appointment: { id: 'a', at: '', confirmed: true, today: true, video: false, can: true } })).toBe(false);
  });
  it('before the patient comes: the theatre and the bed, for the desk that has them', () => {
    const c = { id: 'c', planned_on: '2026-12-29', room: null, papers: null, can_arrive: false, theatre: 'open' as const, can_theatre: true, bed: 'GW-04', can_bed: true };
    expect([myTurn({ case: c }), myTurn({ case: { ...c, theatre: 'booked' } }), myTurn({ case: { ...c, theatre: 'booked', bed: null } }), myTurn({ case: { ...c, planned_on: null } })]).toEqual([true, false, true, false]);
  });
});
