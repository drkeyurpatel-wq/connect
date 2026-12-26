import { describe, expect, it } from 'vitest';
import type { Bit } from '@/lib/patient-chart';
import { firstPart, stayLine, stayParts, type HomeStepRow, type StayRoomData, type StayTest } from '@/lib/stay-room';

const now = Date.parse('2026-12-26T08:00:00Z'); const at = (h: number) => new Date(now + h * 3_600_000).toISOString(); const words = (b: Bit[]) => b.map((x) => (typeof x === 'string' ? x : x.d)).join(' ').replace(/ ([,:])/g, '$1').replace(/ +/g, ' ');
const step = (p: Partial<HomeStepRow>): HomeStepRow => ({ id: p.code ?? 's', code: 'SUMMARY', name: 'Summary', desk: 'Consultant', role: 'consultant', status: 'pending', started: at(-1), due: at(1), done_at: null, by: null, note: null, after: null, mine: false, ...p });
const test = (p: Partial<StayTest>): StayTest => ({ id: p.name ?? 't', name: 'Haemoglobin', status: 'ordered', urgency: 'routine', critical: false, at: at(-2), reported_at: null, note: null, due: null, ...p });
const stay = (o: Omit<Partial<StayRoomData>, 'stay'> & { stay?: Partial<StayRoomData['stay']> } = {}): StayRoomData => ({
  row: null, plan: { today: null, before: [] }, flags: [], papers: [], op: null, tests: [], opinions: [], requests: [], complaints: [], round: null, family: { people: [], told: [], opened: null, passes: [] }, insurance: [], home: null, care: null, tasks: [], step: null, log: [], ai: [],
  can: { plan: true, flag: true, service: true, order: true, orders: false, see: true, mark: true, home: true, survey: false, bed: true, admit: true, insure: false, theatre: false, family: true, money: false, papers: true }, ...o,
  stay: { id: 'a', centre_id: 'x', person_id: 'p', name: 'Shabnam Joshi', h1: 'H1-1', age: 44, sex: 'female', language: 'gu', area: null, city: null, mobile: null, practice: false, what: 'Womb removal', doctor: 'Dr Kavita Desai', speciality: null, kind: 'planned', status: 'admitted', payer_type: 'cash', payer: null,
    bed: 'TS-07', bed_id: 'b', ward: 'Twin Sharing', room: null, arrived_at: at(-20), admitted_at: at(-19), accepted_at: at(-18), goes_on: null, days: 3, day: 2, left_at: null, case_id: 'c', needs_theatre: true, advised_at: at(-200), counsellor: null, ...o.stay },
});
const part = (r: StayRoomData, key: string) => stayParts(r, now).find((l) => l.key === key); const say = (r: StayRoomData, key: string) => words(part(r, key)!.say);

describe('the page of one stay', () => {
  it('puts a critical report before everything else in the tests, and is done when every report is seen', () => {
    const r = stay({ tests: [test({ status: 'taken', name: 'Creatinine' }), test({ status: 'reported', critical: true })] }); expect(part(r, 'tests')!.state).toBe('stop'); expect(say(r, 'tests')).toBe('Critical: Haemoglobin, the doctor has not seen it');
    r.tests = [test({ status: 'reported' }), test({ status: 'ordered', name: 'MRI' })]; expect(say(r, 'tests')).toBe('Report for the doctor: Haemoglobin'); expect(words(part(r, 'tests')!.also!.bits)).toBe('To be done: MRI'); expect(part(r, 'tests')!.count).toBe('0/2');
    r.tests = [test({ status: 'closed' })]; expect(part(r, 'tests')!.state).toBe('done');
  });
  it('names the desk and the step that keeps the patient in the bed', () => {
    const r = stay({ home: { id: 'd', status: 'in_progress', type: 'routine', planned_on: null, fit_at: at(-3), left_at: null, target: 120, by: null, steps: [step({ code: 'SUMMARY', status: 'done' }), step({ code: 'BILL', name: 'Final bill', desk: 'Billing', due: at(-1) }), step({ code: 'GATE', name: 'Gate pass', started: null, due: null })] } });
    const h = part(r, 'home')!; expect(h.state).toBe('stop'); expect(words(h.say)).toBe('Waits for: Final bill'); expect([h.desk, h.count]).toEqual(['Billing', '1/3']); expect(words(h.also!.bits)).toBe('Fit since 3 h of 2 h allowed'); expect(part(r, 'plan')).toBeUndefined();
    r.home!.steps.forEach((x) => { x.status = 'done'; }); expect(say(r, 'home')).toBe('Everything is done: the patient can leave');
  });
  it('says who has the patient when the operation did not happen before going home', () => {
    const r = stay({ stay: { status: 'discharged', left_at: at(-1) }, home: { id: 'd', status: 'left', type: 'routine', planned_on: null, fit_at: at(-3), left_at: at(-1), target: 120, by: null, steps: [] }, again: { id: 'c2', open: true, who: 'Khushbu', date: null } });
    const o = part(r, 'op')!; expect(o.state).toBe('stop'); expect(words(o.say)).toBe('Went home before the operation'); expect([o.desk, o.staff]).toEqual(['Counsellor', 'Khushbu']); r.again!.open = false; expect(part(r, 'op')!.state).toBe('done');
  });
  it('never says "home" for a patient who has died or went to another hospital', () => {
    const r = stay({ home: { id: 'd', status: 'in_progress', type: 'death', planned_on: null, fit_at: at(-1), left_at: null, target: 120, by: null, steps: [step({})] } }); const all = () => [...stayParts(r, now).flatMap((l) => [l.label, words(l.say), l.also ? words(l.also.bits) : '']), ...stayLine(r).map((s) => s.label)].join(' | ');
    expect(all()).not.toMatch(/home/i); expect(part(r, 'family')).toBeUndefined(); expect(part(r, 'round')).toBeUndefined(); expect(stayLine(r).map((s) => s.label)).toContain('Died');
    r.home!.status = 'left'; r.home!.left_at = at(0); r.stay.status = 'discharged'; expect(all()).not.toMatch(/home/i);
    r.home!.type = 'referred_out'; expect(all()).not.toMatch(/went home|fit to go home/i); expect(all()).toMatch(/another hospital/i);
  });
  it('opens what my own desk has to do first', () => {
    const r = stay({ tasks: [{ task_id: '1', code: 'DIAGNOSTIC_ORDER', name: 'Test', desk: 'Diagnostics desk', staff: null, due_at: at(-2), mine: false }, { task_id: '2', code: 'SERVICE_REQUEST', name: 'Water', desk: 'Room coordinator', staff: null, due_at: at(1), mine: true }], tests: [test({})], requests: [{ id: 'q', name: 'Water', note: null, at: at(-1), desk: 'Room coordinator', staff: null, due: at(1) }], plan: { today: { text: 'x', at: at(-1), by: null }, before: [] }, can: { ...stay().can, plan: false } });
    expect(firstPart(stayParts(r, now), now)).toBe('needs'); r.tasks[1].mine = false; expect(firstPart(stayParts(r, now), now)).toBe('tests');
  });
});
