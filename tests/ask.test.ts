import { describe, expect, it } from 'vitest';
import { ask, EXAMPLES, type AskNames } from '../src/lib/ask';

const n: AskNames = {
  hospitals: [{ id: 'h1', name: 'Health1 Shilaj' }, { id: 'h2', name: 'Health1 Vastral' }],
  doctors: [{ id: 'd1', name: 'Dr Arjun Mehta (demo)' }, { id: 'd2', name: 'Dr Rakesh Patel (demo)' }, { id: 'd3', name: 'Dr Jinal Patel (demo)' }],
  specialities: [{ id: 's1', name: 'Cardiology' }, { id: 's2', name: 'Joint Replacement' }, { id: 's3', name: 'General Surgery' }],
  stops: ['enquiry', 'appointment', 'opd', 'tests', 'surgery', 'insurance', 'bed', 'theatre', 'home', 'followup'],
};
const a = (q: string) => { const r = ask(q, n)[0] ?? null; return r && { list: r.list, centre: r.centre, ...Object.fromEntries(Object.entries(r.params).filter(([k, v]) => v !== '' && v !== 0 && v !== false && k !== 'page')) }; };

describe('a question in plain words', () => {
  it('finds the list, the hospital and how late', () => {
    expect(a('late surgery patients in Vastral')).toEqual({ list: 'surgery', centre: 'h2', view: 'late' });
    expect(a('Who is overdue at Shilaj?')).toEqual({ list: 'late', centre: 'h1' });
    expect(a('patients about to be lost')).toEqual({ list: 'risk', centre: null });
  });
  it('knows doctors by one name when it is clear, and offers each of them when it is not', () => {
    expect(a("Dr Mehta's tests not done")).toEqual({ list: 'tests', centre: null, stage: 'no_plan,planned,to_do', doctor: 'd1' });
    expect(a('surgery of dr jinal patel')).toMatchObject({ list: 'surgery', doctor: 'd3' });
    expect(ask('surgery dr patel', n).map((r) => r.params.doctor)).toEqual(['d2', 'd3']); expect(a('surgery dr patel')).not.toHaveProperty('q');
  });
  it('reads days of silence, the day of a step and who pays', () => {
    expect(a('surgery patients nobody called for 5 days')).toEqual({ list: 'surgery', centre: null, quiet: '5' });
    expect(a('follow-up visits tomorrow')).toEqual({ list: 'followup', centre: null, stage: 'visit', day: 'tomorrow' });
    expect(a('PMJAY waiting for approval over 3 days')).toEqual({ list: 'insurance', centre: null, stage: 'sent', payer: 'pmjay', quiet: '3' });
    expect(a('enquiries not booked for a week')).toEqual({ list: 'enquiry', centre: null, stage: 'spoke', quiet: '7' });
  });
  it('keeps an operation or a scan as the search word', () => {
    expect(a('knee replacement surgery high risk')).toEqual({ list: 'surgery', centre: null, view: 'high', q: 'knee replacement' });
    expect(a('MRI not done')).toEqual({ list: 'tests', centre: null, stage: 'no_plan,planned,to_do', q: 'mri' });
    expect(a('heart patients without a date surgery')).toMatchObject({ list: 'surgery', stage: 'advised,told,missed', speciality: 's1' });
  });
  it('leaves a name to the patient search and does not answer what it cannot read', () => {
    expect(a('Ramesh Trivedi')).toBeNull(); expect(a('9825012345')).toBeNull(); expect(a('surgery profit margin versus last financial quarter')).toBeNull();
  });
  it('answers its own examples, and only for lists the person has', () => {
    for (const x of EXAMPLES) expect(ask(x.q, n), x.q).toHaveLength(1);
    expect(ask('surgery patients late', { ...n, stops: ['opd'] })).toEqual([]);
  });
});
