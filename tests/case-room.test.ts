import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { caseLine, counts, firstLane, lanes, laneOf, type CaseRoomData, type RoomPaper } from '@/lib/case-room';
import type { Bit } from '@/lib/patient-chart';

const now = Date.parse('2026-12-26T06:00:00Z'); const day = (n: number) => new Date(now + n * 86_400_000).toISOString(); const words = (b: Bit[]) => b.map((x) => (typeof x === 'string' ? x : x.d)).join(' ').replace(/ ([,:])/g, '$1').replace(/ +/g, ' ');
const paper = (p: Partial<RoomPaper>): RoomPaper => ({ id: 'p1', group: 'clinical', name: 'Blood arranged', role_id: 'coord', role: 'patient_coordinator', desk: 'Patient coordinator', due_at: day(2), status: 'pending', note: null, done_at: null, by: null, by_app: false, late: false, auto: null, task: 't1', ...p });
const room = (o: { [K in keyof CaseRoomData]?: Partial<CaseRoomData[K]> | null } = {}): CaseRoomData => ({
  case: { id: 'c1', centre_id: 'x', person_id: 'p', name: 'Vinod Mehta', h1: 'H1-1', age: 67, sex: 'male', language: 'gu', area: null, city: null, mobile: null, mobile_masked: null, practice: false, what: 'PCNL', procedure_id: null, procedure_text: null, urgency: 'planned', needs_theatre: true, doctor: 'Dr Jay Bhavsar', speciality: 'Urology', visit_id: null, stay_days: 3, room_type: 'General', special_items: null,
    payer_type: 'insurance', advised_at: day(-6), planned_on: null, missed: false, decision: null, counsellor_id: null, counsellor: null, open: true, lost: false, lost_reason: null, lost_to: null, close_note: null, closed_at: null, estimate_paise: null, discount_paise: 0, ...(o.case ?? {}) },
  here: (o.here as CaseRoomData['here']) ?? null, payer: (o.payer as string | undefined) ?? 'Star Health', dates: { told: null, agreed: null, dated: null, called: null, ...(o.dates ?? {}) }, row: (o.row as CaseRoomData['row']) ?? null, op: (o.op as CaseRoomData['op']) ?? null, kept: (o.kept as CaseRoomData['kept']) ?? null, request: (o.request as CaseRoomData['request']) ?? null,
  tests: (o.tests as CaseRoomData['tests']) ?? [], items: (o.items as RoomPaper[]) ?? [], step: (o.step as CaseRoomData['step']) ?? null, arrive: false, desk: { case: { id: 'c1' }, can: { work: true, view: true, case: true, theatre: false, insure: false, bed: false, admit: false }, places: { theatre: null, insurance: null, call: null } }, log: [], ai: [],
  ticks: { estimate: 'open', insurance: 'open', fitness: 'open', theatre: 'open', room: 'open', told: 'open', ...(o.ticks as Record<string, string> ?? {}) }, papers: null, stay: (o.stay as CaseRoomData['stay']) ?? null, tasks: (o.tasks as CaseRoomData['tasks']) ?? [], estimates: [], discounts: (o.discounts as CaseRoomData['discounts']) ?? [], talks: [], insurance: null, reasons: [],
  can: { money: true, work: true, approve: false, insure: false, theatre: false, checklist: true, ...(o.can ?? {}) },
});
// The words say "yesterday" by the clock of the computer: it stands still on the day of these examples.
beforeAll(() => { vi.useFakeTimers({ now, toFake: ['Date'] }); }); afterAll(() => { vi.useRealTimers(); });
const of = (r: CaseRoomData, key: string, role: string | null = null) => lanes(r, role, now).find((l) => l.key === key)!;

describe('the page of one operation', () => {
  it('puts every paper with the part it belongs to', () => {
    expect(laneOf({ group: 'money', auto: 'COST_ACCEPTED', role: 'counsellor' })).toBe('cost'); expect(laneOf({ group: 'money', auto: 'APPROVAL_ASKED', role: 'cashless_desk' })).toBe('insurance'); expect(laneOf({ group: 'money', auto: null, role: 'cashless_desk' })).toBe('insurance');
    expect(laneOf({ group: 'consent', auto: null, role: 'consultant' })).toBe('papers'); expect(laneOf({ group: 'something new', auto: null, role: 'x' })).toBe('papers');
  });
  it('says before a date is fixed only what can be done now', () => {
    const l = lanes(room(), null, now); expect(l.map((x) => x.state)).toEqual(['open', 'open', 'later', 'later', 'later', 'later', 'later']);
    expect(words(l[0].say)).toBe('The cost has not been told yet'); expect(words(l[1].say)).toBe('Star Health, no request yet');
  });
  it('is ready only when nothing is left, also when the main thing is done', () => {
    const op = { id: 'o', at: day(3), end: new Date(now + 3 * 86_400_000 + 110 * 60_000).toISOString(), room: 'Theatre 2', status: 'booked', anaesthetist: null, implant_needed: true, implant_ready: false, equipment: null, emergency: false };
    const r = room({ case: { planned_on: day(3).slice(0, 10) }, ticks: { theatre: 'done' }, op, items: [paper({ group: 'theatre', auto: 'THEATRE_BOOKED', status: 'done', role: 'ot_coordinator' }), paper({ id: 'p2', group: 'theatre', auto: 'IMPLANT_READY', role: 'ot_coordinator', desk: 'OT' })] });
    const t = of(r, 'theatre'); expect(t.state).toBe('doing'); expect(t.ok).toBe(1); expect(words(t.say)).toContain('Theatre 2'); expect(words(t.also!.bits)).toBe('The implant is not here yet, No anaesthetist yet'); expect(t.desk).toBe('OT');
    r.items[1].status = 'done'; expect(of(r, 'theatre').state).toBe('done');
    const byHand = of({ ...r, op: null }, 'theatre'); expect([byHand.state, byHand.desk, words(byHand.say)]).toEqual(['doing', 'Patient coordinator', 'Ticked by hand, but no time in the theatre plan']);
  });
  it('names the desk with the earliest part, from its work or from its papers', () => {
    const r = room({ case: { planned_on: day(3).slice(0, 10) }, items: [paper({ due_at: day(2) }), paper({ id: 'p2', due_at: day(1), desk: 'Consultant', role_id: 'doc', name: 'Medicines to stop' })], tasks: [{ task_id: 'k', code: 'CASE_ESTIMATE', name: 'Counsel', desk: 'Counsellor', staff: 'Parul', due_at: day(-1), mine: true }] });
    const f = of(r, 'fitness', 'coord'); expect(f.desk).toBe('Consultant'); expect(f.mine).toBe(true); expect(words(f.say)).toBe('Missing: Medicines to stop, Blood arranged');
    const c = of(r, 'cost'); expect([c.desk, c.staff]).toEqual(['Counsellor', 'Parul']);
  });
  it('opens what my desk has to do first, then what is stuck or late', () => {
    const items = [paper({ due_at: day(-1) }), paper({ id: 'p2', group: 'room', desk: 'Room coordinator', role_id: 'room', role: 'room_coordinator', due_at: day(2) })]; const r = room({ case: { planned_on: day(3).slice(0, 10) }, ticks: { estimate: 'done', insurance: 'done' }, items });
    expect(firstLane(lanes(r, 'room', now), now)).toBe('bed'); expect(firstLane(lanes(r, 'somebody', now), now)).toBe('fitness'); expect(firstLane(lanes(room({ ticks: { estimate: 'done', insurance: 'done', fitness: 'done', theatre: 'done', room: 'done', told: 'done' }, case: { planned_on: day(3).slice(0, 10) } }), null, now), now)).toBe('papers');
  });
  it('tells what the insurer said and what is left for the patient', () => {
    const q = { id: 'q', status: 'partly_approved', kind: 'preauth', payer: 'Star Health', tpa: null, ref: null, asked: 42000000, given: 15000000, sent_at: day(-3), decided_at: day(-1), query: null, note: null, can: false };
    const l = of(room({ request: q, ticks: { insurance: 'done' } }), 'insurance'); expect(words(l.say)).toBe('Star Health approved ₹1,50,000 yesterday'); expect(words(l.also!.bits)).toBe('The patient pays ₹2,70,000');
    expect(words(of(room({ request: { ...q, status: 'sent' }, ticks: { insurance: 'doing' } }), 'insurance').say)).toContain('no answer for 3 days'); expect(of(room({ request: { ...q, status: 'refused', note: 'Not covered' }, ticks: { insurance: 'stop' } }), 'insurance').state).toBe('stop');
    expect(of(room({ case: { payer_type: 'cash' }, ticks: { insurance: 'na' } }), 'insurance').state).toBe('na');
  });
  it('shows no amount to a desk without the money right', () => {
    const l = of(room({ can: { money: false }, case: { estimate_paise: null }, dates: { told: day(-3), agreed: day(-1) }, ticks: { estimate: 'done' } }), 'cost'); expect(words(l.say)).toBe('The family agreed to the cost yesterday');
  });
  it('warns when the operation stands before the day the patient comes in', () => {
    const op = { id: 'o', at: day(2), end: day(2), room: 'Theatre 1', status: 'booked', anaesthetist: 'Dr M', implant_needed: false, implant_ready: false, equipment: null, emergency: false };
    const t = of(room({ case: { planned_on: day(4).slice(0, 10) }, op, ticks: { theatre: 'doing' } }), 'theatre'); expect(t.also).toEqual({ bits: ['This is before the patient comes in'], bad: true });
  });
  it('draws the way so far with the days between', () => {
    const r = room({ dates: { told: day(-5), agreed: day(-2) }, ticks: { estimate: 'done' }, row: { late: true } as never }); const w = caseLine(r);
    expect(w.map((s) => s.state)).toEqual(['done', 'done', 'done', 'late', 'next', 'next', 'next']); expect(w.slice(0, 3).map((s) => s.gap)).toEqual(['1 d', '3 d', null]);
    expect(caseLine(room({ case: { lost: true, open: false, closed_at: day(-1) } })).at(-1)).toMatchObject({ key: 'lost', state: 'late' }); expect(caseLine(room({ case: { needs_theatre: false } })).some((s) => s.key === 'op')).toBe(false);
  });
  it('does not ask for a call or a bed when the patient lies in one', () => {
    const r = room({ stay: { id: 's', status: 'admitted', admitted_at: day(-1), discharged_at: null } as never, here: { place: 'bed', spot: 'GW-04' } as never, ticks: { room: 'done', told: 'done' }, items: [paper({ group: 'room', auto: 'BED_HELD', status: 'done' }), paper({ id: '2', group: 'instructions', status: 'waived' })] });
    expect([of(r, 'bed').state, words(of(r, 'bed').say), of(r, 'told').state, words(of(r, 'told').say)]).toEqual(['done', 'In bed GW-04', 'done', 'The patient has come in']);
    expect(words(of({ ...r, dates: { ...r.dates, called: day(-2) } }, 'told').say)).toContain('Called');
  });
  it('counts late and stuck papers', () => { expect(counts(room({ items: [paper({ late: true }), paper({ id: '2', status: 'blocked' }), paper({ id: '3', status: 'waived' })] }))).toEqual({ total: 3, ok: 1, late: 1, stuck: 1 }); });
});
