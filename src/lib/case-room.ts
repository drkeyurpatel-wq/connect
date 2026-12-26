import type { Step } from './ai';
import { clock, dayMonth, daysFrom, dayWord, span } from './due';
import { formatRupees } from './format';
import type { RequestFacts, RequestLong } from './insurance';
import { PAYER, plain, type Here } from './line';
import { OT_STATUS } from './ot';
import type { Paper, PaperCount, PapersPage } from './papers';
import type { Bit, LineStop, LogItem, Reason } from './patient-chart';

/**
 * One operation, seen by every desk that prepares it. The database gives the facts (crm_private.case_page); this file says in words what is
 * ready, what is missing, which desk has it and by when, so that the page and its tests agree.
 */
export type RoomPaper = Paper & { role: string; task: string | null };
export type RoomTask = { task_id: string; code: string; name: string; desk: string; staff: string | null; due_at: string | null; mine: boolean };
export type Estimate = { no: number; kind: string; room_type: string | null; payer_type: string | null; lines: { label: string; amount_paise: number | string }[]; total_paise: number | null; change: number | null; note: string | null; at: string; by: string | null; accepted: boolean };
export type Discount = { id: string; amount_paise: number; reason: string; status: string; approved_paise: number | null; note: string | null; at: string; by: string | null };
export type RoomTest = { id: string; name: string; status: string; reported_at: string | null; planned_on: string | null; critical: boolean };
export type CaseRoomData = {
  case: { id: string; centre_id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; area: string | null; city: string | null; mobile: string | null; mobile_masked: string | null; practice: boolean;
    what: string | null; procedure_id: string | null; procedure_text: string | null; urgency: string; needs_theatre: boolean; doctor: string | null; speciality: string | null; visit_id: string | null; stay_days: number | null; room_type: string | null; special_items: string | null;
    payer_type: string | null; advised_at: string; planned_on: string | null; missed: boolean; decision: string | null; counsellor_id: string | null; counsellor: string | null; open: boolean; lost: boolean; lost_reason: string | null; lost_to: string | null; close_note: string | null; closed_at: string | null; estimate_paise: number | null; discount_paise: number };
  here: Here | null; payer: string | null; dates: { told: string | null; agreed: string | null; dated: string | null; called: string | null };
  row: { stage: string; since: string | null; open: boolean; risk: number; state: string | null; state_on: string | null; last: string | null; nobody: boolean; late: boolean; reasons: Reason[] } | null;
  op: { id: string; at: string; end: string; room: string; status: string; surgeon?: string | null; anaesthetist: string | null; implant_needed: boolean | null; implant_ready: boolean; equipment: string | null; emergency: boolean } | null;
  kept: { bed: string; ward: string; room: string | null } | null; request: RequestFacts & { decided_at: string | null } | null; tests: RoomTest[] | null; items: RoomPaper[]; step: { id: string; code: string; own: boolean } | null; arrive: boolean;
  desk: Pick<PapersPage, 'can' | 'places'> & { case: { id: string }; team?: string[] | null }; log: LogItem[]; ai: Step[];
  ticks: Record<string, string>; papers: PaperCount | null; stay: { id: string; status: string; admitted_at: string | null; discharged_at: string | null } | null; tasks: RoomTask[]; estimates: Estimate[]; discounts: Discount[];
  talks: { kind: string; note: string | null; decision: string | null; at: string; by: string | null }[]; insurance: RequestLong[] | null;
  reasons: { code: string; name: string; needs_date: boolean }[]; can: { money: boolean; work: boolean; approve: boolean; insure: boolean; theatre: boolean; checklist: boolean };
};

export type LaneKey = 'cost' | 'insurance' | 'fitness' | 'papers' | 'theatre' | 'bed' | 'told';
/** done: nothing is left. doing: a part is there. later: it starts when the admission date is fixed. na: this patient does not need it. */
export type LaneState = 'done' | 'doing' | 'open' | 'stop' | 'later' | 'na';
export type Lane = {
  key: LaneKey; label: string; state: LaneState; say: Bit[]; also: { bits: Bit[]; bad?: boolean } | null; papers: RoomPaper[]; left: RoomPaper[]; ok: number;
  /** Who has the next part of it, and until when. */ desk: string | null; staff: string | null; due: string | null; mine: boolean;
};
export const LANES: [LaneKey, string][] = [['cost', 'Cost'], ['insurance', 'Insurance'], ['fitness', 'Fitness'], ['papers', 'Papers and consent'], ['theatre', 'Theatre'], ['bed', 'Bed'], ['told', 'Patient told']];
const TICK: Partial<Record<LaneKey, string>> = { cost: 'estimate', insurance: 'insurance', fitness: 'fitness', theatre: 'theatre', bed: 'room', told: 'told' };
const TASK: Record<string, LaneKey> = { CASE_ESTIMATE: 'cost', DISCOUNT_DECIDE: 'cost', CASHLESS_SEND: 'insurance', CASHLESS_QUERY: 'insurance', CASHLESS_CHASE: 'insurance', INSURANCE_TELL: 'insurance', PREOP_CALL: 'told' };
const GROUP: Record<string, LaneKey> = { clinical: 'fitness', identity: 'papers', consent: 'papers', theatre: 'theatre', room: 'bed', instructions: 'told' };

/** The part of the page a paper belongs to. Money papers of the insurance desk stand with the insurer, the others with the cost. */
export const laneOf = (p: Pick<RoomPaper, 'group' | 'auto' | 'role'>): LaneKey => (p.group === 'money' ? (/^(PAYER|APPROVAL)/.test(p.auto ?? '') || p.role === 'cashless_desk' ? 'insurance' : 'cost') : GROUP[p.group] ?? 'papers');

const d = (v: string | number): Bit => ({ d: String(v) });
const day = (v: string): Bit => { const w = dayWord(v); return /^(today|tomorrow|yesterday)$/.test(w) ? w : d(w); };
const isLeft = (p: RoomPaper) => p.status === 'pending' || p.status === 'blocked';
/** "Missing: Blood arranged, Fitness from the physician and 2 more". Long names stand alone, so that a row stays two lines high. */
function missing(left: RoomPaper[]): Bit[] {
  const [a, second] = left; if (!a) return []; const b = second && a.name.length + second.name.length <= 72 ? second : null; const more = left.length - (b ? 2 : 1);
  return ['Missing', ': ', a.name, ...(b ? [', ', b.name] : []), ...(more > 0 ? ['and' as Bit, d(more), 'more' as Bit] : [])];
}

type Told = { say: Bit[]; also?: Lane['also'] };
const SAY: Record<LaneKey, (r: CaseRoomData, left: RoomPaper[], now: number) => Told> = {
  cost: (r) => {
    const c = r.case; const sum = r.can.money && c.estimate_paise ? formatRupees(c.estimate_paise - (c.discount_paise || 0)) : null; const asked = r.discounts.find((x) => x.status === 'pending');
    const waits = asked ? { bits: ['A discount of', d(formatRupees(asked.amount_paise)), 'waits for the unit head'] as Bit[] } : null;
    if (r.ticks.estimate === 'done') return { say: [...(sum ? [d(sum), 'agreed' as Bit] : ['The family agreed to the cost' as Bit]), ...(r.dates.agreed ? [day(r.dates.agreed)] : [])], also: waits };
    if (r.dates.told) return { say: [...(sum ? [d(sum), 'told' as Bit] : ['The cost was told' as Bit]), day(r.dates.told), ', ', 'the family has not agreed yet'], also: waits };
    return { say: ['The cost has not been told yet'] };
  },
  insurance: (r, _left, now) => {
    const c = r.case; const q = r.request; const who = q?.payer ?? r.payer;
    if (c.payer_type === 'cash') return { say: ['Self-pay'] };
    if (!c.payer_type && !who) return { say: ['Not known yet who pays'] };
    if (!q) { const t = r.ticks.insurance; const w = t === 'done' ? 'approved' : t === 'stop' ? 'said no' : t === 'doing' ? 'waiting for the answer' : 'no request yet'; return { say: who ? [d(who), ', ', w] : [PAYER[c.payer_type as string] ?? 'Insurance', ', ', w] }; }
    if (q.status === 'to_send') return { say: [d(q.payer), ', ', 'the request is not sent yet'] };
    if (q.status === 'sent') return { say: [d(q.payer), ', ', 'sent', ...(q.sent_at ? [day(q.sent_at), ', ' as Bit, 'no answer for' as Bit, d(span(now - Date.parse(q.sent_at)))] : [])] };
    if (q.status === 'query') return { say: [d(q.payer), 'asks', ...(q.query ? [': ' as Bit, d(`“${q.query}”`)] : [])], also: { bits: ['The insurer waits for our answer'], bad: true } };
    if (q.status === 'refused') return { say: [d(q.payer), 'said no'], also: q.note ? { bits: [d(q.note)], bad: true } : null };
    const gap = q.asked && q.given ? q.asked - q.given : 0;
    return { say: [d(q.payer), 'approved', ...(q.given ? [d(formatRupees(q.given))] : q.status === 'partly_approved' ? ['a part' as Bit] : []), ...(q.decided_at ? [day(q.decided_at)] : [])], also: gap > 0 ? { bits: ['The patient pays', d(formatRupees(gap))] } : null };
  },
  fitness: (r, left) => {
    const wait = (r.tests ?? []).filter((t) => ['advised', 'ordered', 'taken'].includes(t.status)); const see = (r.tests ?? []).filter((t) => t.status === 'reported');
    const also = see.length > 0 ? { bits: ['Report for the doctor', ': ', d(see.map((t) => t.name).join(', '))] as Bit[], bad: see.some((t) => t.critical) } : wait.length > 0 ? { bits: ['Test not finished', ': ', d(wait.map((t) => t.name).join(', '))] as Bit[] } : null;
    return { say: left.length > 0 ? missing(left) : ['Everything is there'], also };
  },
  papers: (_r, left) => ({ say: left.length > 0 ? missing(left) : ['Everything is there'] }),
  theatre: (r, left) => {
    const o = r.op; if (!o) return { say: !r.case.needs_theatre ? ['Treatment without an operation'] : r.ticks.theatre === 'done' ? ['Ticked by hand, but no time in the theatre plan'] : ['No theatre time yet'] };
    const time: Bit[] = [d(o.room), ', ', day(o.at), ', ', d(`${clock(o.at)} – ${clock(o.end)}`)];
    if (o.status !== 'booked') return { say: [...time, ', ', OT_STATUS[o.status] ?? o.status] };
    const gaps: Bit[] = [...(o.implant_needed && !o.implant_ready ? ['The implant is not here yet' as Bit] : []), ...(o.anaesthetist ? [] : ['No anaesthetist yet' as Bit])];
    const early = r.stay === null && r.case.planned_on !== null && daysFrom(o.at) < daysFrom(r.case.planned_on); const rest = missing(left.filter((p) => !['THEATRE_BOOKED', 'THEATRE_TEAM', 'IMPLANT_READY'].includes(p.auto ?? '')));
    if (early) return { say: time, also: { bits: ['This is before the patient comes in'], bad: true } };
    return { say: time, also: gaps.length > 0 ? { bits: gaps.length > 1 ? [gaps[0], ', ', gaps[1]] : gaps, bad: daysFrom(o.at) <= 1 } : rest.length > 0 ? { bits: rest } : o.anaesthetist ? { bits: ['Anaesthesia', ': ', d(plain(o.anaesthetist))] } : null };
  },
  bed: (r, left) => {
    if (r.here?.place === 'bed' && r.stay) return { say: ['In bed', ...(r.here.spot ? [d(r.here.spot)] : [])] };
    const rest = missing(left.filter((p) => p.auto !== 'BED_HELD')); const also = rest.length > 0 ? { bits: rest } : null;
    if (r.kept) return { say: [d(`${r.kept.bed}, ${r.kept.ward}`), 'is kept'], also };
    if (r.ticks.room === 'done') return { say: ['A bed is kept'], also };
    return { say: [...(r.case.room_type ? [d(r.case.room_type), 'asked for' as Bit, ', ' as Bit] : []), r.case.room_type ? 'no bed kept yet' : 'No bed kept yet'], also };
  },
  told: (r) => {
    if (r.stay && !r.dates.called) return { say: ['The patient has come in'] };
    if (r.ticks.told === 'done') return { say: r.dates.called ? ['Called', day(r.dates.called), ', ', 'the patient knows everything'] : ['The patient knows everything'] };
    const on = r.case.planned_on; const call = on ? new Date(Date.parse(`${on}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10) : null;
    return { say: call && daysFrom(call) > 0 ? ['The call comes up', day(call)] : ['Not called yet'] };
  },
};

/** What is ready for this operation, part by part, with the desk that has the rest of it. */
export function lanes(r: CaseRoomData, myRole: string | null, now = Date.now()): Lane[] {
  const c = r.case; const inHouse = r.stay !== null; const started = c.planned_on !== null || r.items.length > 0 || inHouse;
  return LANES.map(([key, label]) => {
    const papers = r.items.filter((p) => laneOf(p) === key); const left = papers.filter(isLeft).sort((a, b) => a.due_at.localeCompare(b.due_at)); const stuck = left.some((p) => p.status === 'blocked');
    const tick = TICK[key] ? r.ticks[TICK[key] as string] ?? 'open' : papers.length === 0 ? 'open' : left.length === 0 ? 'done' : left.length === papers.length ? 'open' : 'doing';
    const none = tick === 'na' && left.length === 0; const early = !started && !['cost', 'insurance'].includes(key) && !(key === 'theatre' && r.op);
    // A tick by hand does not make a theatre time: the part stays open until the plan has one.
    const byHand = key === 'theatre' && c.needs_theatre && !r.op && tick === 'done';
    const state: LaneState = none ? 'na' : early ? (key === 'theatre' && !c.needs_theatre ? 'na' : 'later') : tick === 'stop' || stuck ? 'stop' : (tick === 'done' || tick === 'na') && left.length === 0 && !byHand ? 'done' : tick === 'open' && papers.length === left.length ? 'open' : 'doing';
    const t = r.tasks.filter((x) => TASK[x.code] === key).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'))[0]; const p = left[0];
    const first = state === 'done' || state === 'na' || state === 'later' ? null : t && (!p || (t.due_at ?? '9') <= p.due_at) ? { desk: t.desk, staff: t.staff, due: t.due_at } : p ? { desk: p.desk, staff: null, due: p.due_at } : byHand ? { desk: papers.find((x) => x.auto === 'THEATRE_BOOKED')?.desk ?? null, staff: null, due: null } : null;
    const block = left.find((x) => x.status === 'blocked');
    const told: Told = early ? { say: ['After the admission date is fixed'] } : block ? { say: ['Stuck', ': ', block.name], also: block.note ? { bits: [d(block.note)], bad: true } : null } : SAY[key](r, left, now);
    return { key, label, state, say: told.say, also: told.also ?? null, papers, left, ok: papers.length - left.length, desk: first?.desk ?? null, staff: first?.staff ?? null, due: first?.due ?? null, mine: c.open && !early && state !== 'done' && (left.some((x) => x.role_id === myRole) || r.tasks.some((x) => TASK[x.code] === key && x.mine && x.task_id === r.step?.id)) };
  });
}

/** The part that is opened first: what my own desk still has to do, else the first one that is stuck or late, else the next one that is not ready. */
export function firstLane(all: Lane[], now = Date.now()): LaneKey | null {
  const open = all.filter((l) => ['open', 'doing', 'stop'].includes(l.state)); const due = (l: Lane) => (l.due ? Date.parse(l.due) : Infinity);
  const by = (list: Lane[]) => [...list].sort((a, b) => due(a) - due(b))[0]?.key ?? null;
  return by(open.filter((l) => l.mine)) ?? by(open.filter((l) => l.state === 'stop' || due(l) <= now)) ?? by(open);
}

export type RawStop = { key: string; label: string; at: string | null; done: boolean; sub: string | null };
/** Stops in their order as a line: what is behind us, where the patient stands, what comes, and the days between two stops. */
export function wayOf(raw: RawStop[], open: boolean, late: boolean): LineStop[] {
  const last = raw.reduce((m, s, i) => (s.done ? i : m), 0); const here = raw.findIndex((s, i) => !s.done && i > last);
  return raw.map((s, i) => {
    const next = raw.slice(i + 1).find((x) => x.at && x.done); const days = s.at && s.done && next?.at ? daysFrom(next.at) - daysFrom(s.at) : null;
    return { key: s.key, label: s.label, sub: s.sub, state: s.done ? 'done' : i < last ? 'skip' : i === here && open ? (late ? 'late' : 'here') : 'next', gap: days !== null && days > 0 && next === raw[i + 1] ? `${days} d` : null };
  });
}

/** The way of this operation as one line: advised, cost told, agreed, date fixed, comes in, operation, home. With the time each part took. */
export function caseLine(r: CaseRoomData): LineStop[] {
  const c = r.case; const op = r.op; const over = op ? ['ended', 'out'].includes(op.status) : false; const cameIn = r.stay?.admitted_at ?? (r.stay ? r.stay.discharged_at ?? c.planned_on : null);
  const raw: RawStop[] = [
    { key: 'advised', label: 'Advised', at: c.advised_at, done: true, sub: dayMonth(c.advised_at) },
    { key: 'told', label: 'Cost told', at: r.dates.told, done: r.dates.told !== null || r.ticks.estimate === 'done', sub: r.dates.told ? dayMonth(r.dates.told) : null },
    { key: 'agreed', label: 'Family agreed', at: r.dates.agreed, done: r.ticks.estimate === 'done', sub: r.dates.agreed ? dayMonth(r.dates.agreed) : null },
    { key: 'dated', label: 'Date fixed', at: r.dates.dated, done: c.planned_on !== null || r.stay !== null, sub: r.dates.dated ? dayMonth(r.dates.dated) : null },
    { key: 'in', label: r.stay ? 'Came in' : 'Comes in', at: r.stay?.admitted_at ?? null, done: r.stay !== null, sub: cameIn ? dayMonth(cameIn) : c.planned_on ? dayWord(c.planned_on) : null },
    ...(c.needs_theatre ? [{ key: 'op', label: 'Operation', at: over ? op!.at : null, done: over, sub: op ? `${dayWord(op.at)}, ${clock(op.at)}` : null }] : []),
    { key: 'home', label: 'Home', at: r.stay?.discharged_at ?? null, done: Boolean(r.stay?.discharged_at), sub: r.stay?.discharged_at ? dayMonth(r.stay.discharged_at) : null },
  ];
  const stops = wayOf(raw, c.open || r.stay !== null, c.open && Boolean(r.row?.late || c.missed)); const last = raw.reduce((m, x, k) => (x.done ? k : m), 0);
  if (c.lost) return [...stops.slice(0, last + 1), { key: 'lost', label: 'Did not go ahead', sub: c.closed_at ? dayMonth(c.closed_at) : null, state: 'late' }];
  return stops;
}

/** Papers in all, ready and late, for the head of the page. */
export const counts = (r: CaseRoomData) => ({ total: r.items.length, ok: r.items.filter((p) => !isLeft(p)).length, late: r.items.filter((p) => p.late).length, stuck: r.items.filter((p) => p.status === 'blocked').length });
