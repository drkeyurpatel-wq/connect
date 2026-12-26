import { beforeAll, afterAll, describe, expect, it, vi } from 'vitest';
import { summary, whereNow, type Bit, type ChartData, type LogItem, type OpenItem } from '../src/lib/patient-chart';
import { landmarks } from '../src/lib/road';

const NOW = Date.parse('2026-12-28T06:00:00Z'); const text = (bits: Bit[]) => bits.map((b) => (typeof b === 'string' ? b : b.d)).join(' ');
const log = (at: string, kind: string, more: Partial<LogItem> = {}): LogItem => ({ at, kind, part: 'x', ...more });
const open = (stop: OpenItem['stop'], more: Partial<OpenItem> = {}): OpenItem => ({ id: 'x:1', kind: 'followup', stop, stage: 'call', what: null, doctor: null, state: null, state_on: null, plan_on: null, at: null, since: null, desk: null, staff: null, due: null, late: false, nobody: false, tries: 0, risk: 0, reasons: [], task: null, code: null, mine: false, may: false, value: null, centre: 'c', ...more });
const chart = (over: { facts?: Partial<ChartData['facts']>; log?: LogItem[]; open?: OpenItem[]; tests?: ChartData['tests']; died?: string } = {}): ChartData => ({
  person: { id: 'p', name: 'A Patient', h1: 'H1-1', age: 60, sex: 'f', city: null, language: 'gu', centre_id: 'c', mobile: null, mobile_masked: null, is_training: false, died_on: over.died ?? null, merged_into_id: null, gone: false, card: null },
  road: [], centres: ['c'], asks: [], family: 0, money: false, relatives: [], open: over.open ?? [], tests: over.tests ?? null, log: over.log ?? [], facts: { visits: 1, stays: 0, missed: 0, ...over.facts },
});
const CASE = { id: 'k', what: 'Coronary angiography', doctor: 'Dr Hemant Oza', advised_at: '2026-12-12T07:00:00Z', open: true, planned_on: '2026-12-30', room: null, decision: null, counsellor: null, told_at: '2026-12-13T07:00:00Z', agreed: true, amount: null, lost: null, ticks: null, papers: { total: 12, ok: 7, late: 0 } };

beforeAll(() => { vi.useFakeTimers(); vi.setSystemTime(NOW); }); afterAll(() => { vi.useRealTimers(); });

describe('the summary of a patient', () => {
  it('names the doctor who advised the operation, not another doctor the patient has seen', () => {
    expect(text(summary(chart({ facts: { case: CASE, doctors: ['Dr Alok Naik', 'Dr Hemant Oza'] } }), NOW)[0].bits)).toBe('Coronary angiography advised 12 Dec by Hemant Oza'.replace('Hemant Oza', text([{ d: 'Dr Hemant Oza' }])));
  });
  it('leaves the doctor out when several were seen and nobody knows who advised it', () => {
    expect(text(summary(chart({ facts: { case: { ...CASE, doctor: null }, doctors: ['Dr Alok Naik', 'Dr Hemant Oza'] } }), NOW)[0].bits)).toBe('Coronary angiography advised 12 Dec');
  });
  it('says that the day for going home has passed', () => {
    const at = (goes_on: string | null) => summary(chart({ facts: { inside: { admission: 'a', bed: 'GW-01', ward: 'General', day: 4, goes_on, since: '2026-12-25T06:00:00Z', plan: null } } }), NOW)[0];
    expect(text(at('2026-12-27').bits)).toContain('was to go home yesterday'); expect(at('2026-12-27').strong).toBe(true); expect(text(at('2026-12-29').bits)).toContain('goes home tomorrow'); expect(at('2026-12-29').strong).toBe(false); expect(text(at(null).bits)).toContain('no day for going home yet');
  });
  it('after a death nothing else is said about where the patient is', () => { expect(text(whereNow(chart({ died: '2026-12-20', facts: { home_since: '2026-12-20' } })))).toBe('Died on 20 Dec'); });
});

describe('the landmarks on the road', () => {
  const full = chart({
    facts: { source: 'Instagram', first_at: '2026-12-01T05:00:00Z', since: '2026-12-01T05:00:00Z', visits: 2, missed: 1, case: CASE, insurance: { id: 'q', status: 'query', kind: 'preauth', payer: 'Star Health', sent_at: '2026-12-14T06:00:00Z', query: 'Old reports?', decided_at: null, asked: null, given: null }, next_visit: { id: 'n', at: '2026-12-29T06:00:00Z', doctor: 'Dr Hemant Oza', confirmed: false } },
    log: [log('2026-12-14T06:00:00Z', 'insurer_sent'), log('2026-12-12T07:00:00Z', 'advised'), log('2026-12-10T07:00:00Z', 'visit', { what: 'Admission advised', by: 'Dr Hemant Oza', note: 'Angiography' }), log('2026-12-01T05:20:00Z', 'call'), log('2026-12-01T05:00:00Z', 'enquiry', { note: 'Chest pain on walking' })],
    tests: [{ id: 't', name: '2D echo', kind: 'cardiac', status: 'reported', advised: '2026-12-10T07:00:00Z', planned_on: null, done: null, critical: false, place: null, next: null, note: null, doctor: null }, { id: 'u', name: 'ECG', kind: 'cardiac', status: 'closed', advised: '2026-12-10T07:00:00Z', planned_on: null, done: null, critical: false, place: null, next: null, note: null, doctor: null }],
  });
  const of = (k: keyof ReturnType<typeof landmarks>) => landmarks(full)[k]; const fact = (k: keyof ReturnType<typeof landmarks>, label: string) => text(of(k)?.facts.find((f) => f[0] === label)?.[1] ?? []);
  it('says at each landmark what matters there', () => {
    expect(text(of('enquiry')!.head)).toBe('Instagram'); expect(fact('enquiry', 'Called after')).toBe('20 min'); expect(fact('enquiry', 'Asked about')).toBe('Chest pain on walking');
    expect(fact('appointment', 'Confirmed')).toBe('not yet'); expect(fact('appointment', 'Did not come')).toBe('1 time'); expect(text(of('opd')!.head)).toBe('Admission advised'); expect(text(of('tests')!.head)).toBe('1 of 2 still open'); expect(fact('tests', '2D echo')).toBe('doctor to see');
    expect(fact('surgery', 'Papers')).toBe('7 / 12'); expect(fact('surgery', 'The family')).toBe('agreed to the cost'); expect(text(of('insurance')!.head)).toBe('The insurer has a question'); expect(fact('insurance', 'The question')).toBe('Old reports?');
  });
  it('shows no landmark for what has not come yet', () => { expect(Object.keys(landmarks(full))).toEqual(['enquiry', 'appointment', 'opd', 'tests', 'surgery', 'insurance']); });
  it('never shows an amount that did not come from the database', () => { expect(of('surgery')!.facts.map((f) => f[0])).not.toContain('Cost'); expect(of('insurance')!.facts.map((f) => f[0])).not.toContain('Asked for'); });
  it('tells only the present story, not an operation of last year', () => {
    const c = chart({ facts: { since: '2026-12-01T05:00:00Z', source: 'Walk-in', first_at: '2026-12-01T05:00:00Z' }, log: [log('2026-12-01T05:00:00Z', 'enquiry'), log('2025-03-02T05:00:00Z', 'operated'), log('2025-03-01T05:00:00Z', 'admitted')] });
    expect(landmarks(c).theatre).toBeUndefined(); expect(landmarks(c).bed).toBeUndefined();
  });
  it('puts what is open under its landmark', () => { const c = chart({ open: [open('followup', { plan_on: '2026-12-29' }), open('tests')] }); expect(landmarks(c).followup?.open).toHaveLength(1); expect(text(landmarks(c).followup!.head)).toBe('Next follow-up tomorrow'); expect(landmarks(c).tests?.open).toHaveLength(1); });
});
