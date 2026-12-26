import type { PartRow, PartState } from '@/components/hq/Room';
import type { Step } from './ai';
import { wayOf, type RawStop } from './case-room';
import { clock, dayMonth, daysFrom, dayWord, span } from './due';
import { kindText } from './family';
import { formatRupees } from './format';
import { KIND as REQUEST_KIND, type RequestLong } from './insurance';
import { PAYER, plain } from './line';
import { OT_STATUS, OUT_TO } from './ot';
import type { Bit, LineStop, LogItem, Reason } from './patient-chart';

/**
 * One stay in the hospital, seen by every desk that looks after the patient. The database gives the facts (crm_private.stay_page); this file says
 * in words what is done, what waits, which desk has it and by when.
 */
export type StayTest = { id: string; name: string; status: string; urgency: string; critical: boolean; at: string; reported_at: string | null; note: string | null; due: string | null };
export type Opinion = { id: string; reason: string; status: string; at: string; answered_at: string | null; answer: string | null; doctor: string | null; speciality: string | null; due: string | null };
export type StayAsk = { id: string; name: string; note: string | null; at: string; desk: string | null; staff: string | null; due: string | null };
export type StayComplaint = { id: string; about: string; detail: string | null; at: string; desk: string | null; staff: string | null; due: string | null };
export type HomeStepRow = { id: string; code: string; name: string; desk: string | null; role: string | null; status: string; started: string | null; due: string | null; done_at: string | null; by: string | null; note: string | null; after: string | null; mine: boolean };
export type StayTask = { task_id: string; code: string; name: string; desk: string; staff: string | null; due_at: string | null; mine: boolean };
export type StayRoomData = {
  stay: { id: string; centre_id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; area: string | null; city: string | null; mobile: string | null; practice: boolean; died_on?: string | null; what: string | null; doctor: string | null; speciality: string | null; kind: string; /** How an emergency came: own vehicle, ambulance, 108, or sent. */ came_by?: string | null; status: string;
    payer_type: string | null; payer: string | null; bed: string | null; bed_id: string | null; ward: string | null; room: string | null; arrived_at: string | null; admitted_at: string | null; accepted_at: string | null; goes_on: string | null; days: number | null; day: number; left_at: string | null; case_id: string | null; needs_theatre: boolean; advised_at: string | null; counsellor: string | null };
  row: { stage: string; risk: number; nobody: boolean; late: boolean; open: boolean; reasons: Reason[] } | null;
  plan: { today: { text: string; at: string; by: string | null } | null; before: { on: string; text: string }[] };
  flags: { id: string; code: string; name: string; note: string | null }[]; papers: { name: string; desk: string | null; due: string | null; stuck: boolean }[] | null;
  op: { id: string; at: string; end: string; room: string; status: string; surgeon?: string | null; anaesthetist: string | null; implant_needed: boolean | null; implant_ready: boolean; equipment: string | null; emergency: boolean; in_at: string | null; out_at: string | null; out_to: string | null } | null;
  tests: StayTest[] | null; opinions: Opinion[]; requests: StayAsk[]; complaints: StayComplaint[];
  round: { at: string; by: string | null; doctor: number; nursing: number; room: number; food: number; billing: number; comment: string | null } | null;
  family: { people: { id: string; name: string; relation: string; mobile: string; language: string }[]; told: { at: string; kind: string; note: string | null; auto: boolean }[]; opened: number | null; passes: { id: string; kind: string; name: string; relation: string | null; code: string; inside: boolean; since: string | null }[] };
  insurance: RequestLong[] | null;
  home: { id: string; status: string; type: string; planned_on: string | null; fit_at: string | null; left_at: string | null; target: number | null; by: string | null; steps: HomeStepRow[] } | null;
  /** The patient went home before the operation: the case opened for a new date. */ again?: { id: string; open: boolean; who: string | null; date: string | null } | null;
  care: { id: string; status: string; start_on: string | null; visits: number | null } | null; tasks: StayTask[]; step: { id: string; code: string; own: boolean } | null; log: LogItem[]; ai: Step[];
  can: Record<'plan' | 'flag' | 'service' | 'order' | 'orders' | 'see' | 'mark' | 'home' | 'survey' | 'bed' | 'admit' | 'insure' | 'theatre' | 'family' | 'money' | 'papers', boolean>;
};
export type StayPart = 'bed' | 'plan' | 'op' | 'tests' | 'opinions' | 'insurance' | 'needs' | 'round' | 'family' | 'home';
export const STAY_PARTS: [StayPart, string][] = [['bed', 'Bed'], ['plan', 'Plan for today'], ['op', 'Operation'], ['tests', 'Tests'], ['opinions', 'Other doctors'], ['insurance', 'Insurance'], ['needs', 'Requests'], ['round', 'Bedside round'], ['family', 'Family'], ['home', 'Going home']];
/** Which part of the page the work of a desk belongs to. */
const TASK: Record<string, StayPart> = {
  WARD_ACCEPT: 'bed', ADMIT_TO_BED: 'bed', DIAGNOSTIC_ORDER: 'tests', TEST_SEE: 'tests', CRITICAL_RESULT: 'tests', CROSS_CONSULT: 'opinions', CASHLESS_SEND: 'insurance', CASHLESS_QUERY: 'insurance', CASHLESS_CHASE: 'insurance', INSURANCE_TELL: 'insurance',
  SERVICE_REQUEST: 'needs', COMPLAINT_CLOSE: 'needs', FAMILY_DAILY: 'family', DISCHARGE_STEP: 'home', DISCHARGE_LEAVE: 'home', SURGERY_REDATE: 'op',
};
export const partOf = (code: string): StayPart | null => TASK[code] ?? null;
/** Work that is done in the part itself. For the rest the panel beside the page has the step. */
export const IN_PART = new Set(['WARD_ACCEPT', 'CASHLESS_SEND', 'CASHLESS_QUERY', 'CASHLESS_CHASE', 'CROSS_CONSULT', 'SERVICE_REQUEST', 'COMPLAINT_CLOSE', 'FAMILY_DAILY', 'DISCHARGE_STEP', 'DISCHARGE_LEAVE']);
export const ABOUT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Something else' };
export const ROUND: [keyof NonNullable<StayRoomData['round']> & ('doctor' | 'nursing' | 'room' | 'food' | 'billing'), string][] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Bill explained']];

const d = (v: string | number): Bit => ({ d: String(v) });
const day = (v: string): Bit => { const w = dayWord(v); return /^(today|tomorrow|yesterday)$/.test(w) ? w : d(w); };
const names = (list: string[], most = 2): Bit[] => [d(list.slice(0, most).join(', ')), ...(list.length > most ? ['and' as Bit, d(list.length - most), 'more' as Bit] : [])];
const words = (list: string[]): Bit[] => list.flatMap((w, i) => (i > 0 ? [', ' as Bit, w as Bit] : [w as Bit]));
export const isOver = (r: StayRoomData) => r.stay.status === 'discharged' || r.home?.status === 'left';
/** How the patient left, in the words that are right for it. */
export const leftWord = (type: string | null | undefined): string => (type === 'death' ? 'Died' : type === 'referred_out' ? 'Went to another hospital' : 'Went home');
export const DIED = 'death';
/** A patient who leaves against the doctor's advice was never found fit to go. */
export const fitWord = (type: string | null | undefined): string => (type === 'against_advice' ? 'Leaving since' : 'Fit since');
/** The patient has died, or leaves today: nobody plans, asks or visits at the bedside any more. */
const quietBed = (r: StayRoomData) => r.home?.status === 'in_progress';
type Told = { state: PartState; say: Bit[]; also?: PartRow['also']; count?: string | null; desk?: string | null; staff?: string | null; due?: string | null; mine?: boolean };

const SAY: Record<StayPart, (r: StayRoomData, now: number) => Told | null> = {
  bed: (r) => {
    const s = r.stay; if (isOver(r)) return null;
    if (s.status === 'arrived') return { state: 'stop', say: ['Here since', d(clock(s.arrived_at ?? s.admitted_at ?? '')), ', ', 'needs a bed'] };
    const place: Bit[] = [d([s.bed, s.ward].filter(Boolean).join(', '))]; const since: Bit[] = s.admitted_at ? [', ', 'since', day(s.admitted_at)] : [];
    return s.accepted_at ? { state: 'done', say: [...place, ...since] } : { state: 'open', say: place, also: { bits: ['The ward has not received the patient yet'], bad: true }, desk: 'Nursing in-charge' };
  },
  plan: (r, now) => {
    if (isOver(r) || r.stay.status === 'arrived') return null; const t = r.plan.today; if (!t && quietBed(r)) return null;
    if (t) return { state: 'done', say: [d(t.text)], also: { bits: [...(t.by ? [d(plain(t.by)), ', ' as Bit] : []), d(clock(t.at))] } };
    const hour = Number(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', hourCycle: 'h23', timeZone: 'Asia/Kolkata' }).format(now)); const last = r.plan.before[0];
    return { state: hour >= 11 ? 'stop' : 'open', say: ['No plan for today yet'], also: last ? { bits: ['Before', ': ', d(last.text)] } : null, desk: 'Nursing in-charge', mine: r.can.plan };
  },
  op: (r, now) => {
    const o = r.op; const g = r.again;
    if (!o && g) return { state: g.open ? 'stop' : 'done', say: ['Went home before the operation'], also: g.date ? { bits: ['New date', ': ', day(g.date)] } : { bits: [g.open ? 'The counsellor asks about a new date' : 'The case is closed'] }, desk: g.open ? 'Counsellor' : null, staff: g.open ? g.who : null };
    if (!o) return r.stay.needs_theatre ? isOver(r) || r.home?.status === 'in_progress' ? { state: 'na', say: ['No operation in this stay'] } : { state: 'open', say: ['No theatre time yet'], desk: 'OT / cath lab coordinator' } : { state: 'na', say: ['Treatment without an operation'] };
    const where: Bit[] = [d(o.room), ', ', day(o.at), ', ', d(`${clock(o.at)} \u2013 ${clock(o.end)}`)];
    if (o.status === 'out' || o.status === 'ended') return { state: 'done', say: ['Operation over', ...(o.out_at ? [', ' as Bit, day(o.out_at), ', ' as Bit, d(clock(o.out_at))] : [])], also: o.out_to ? { bits: ['Went to', ': ', OUT_TO[o.out_to] ?? o.out_to] } : null };
    if (o.status !== 'booked') return { state: 'doing', say: [OT_STATUS[o.status] ?? o.status, ', ', ...where] };
    const late = now > Date.parse(o.at) + 15 * 60_000; const papers = r.papers ?? []; const near = daysFrom(o.at) <= 1; const stuck = papers.find((p) => p.stuck);
    const also: PartRow['also'] = late ? { bits: ['It should have started', d(span(now - Date.parse(o.at))), 'ago'], bad: true } : stuck ? { bits: ['Stuck', ': ', stuck.name], bad: true } : papers.length > 0 ? { bits: ['Missing', ': ', papers[0].name, ...(papers.length > 1 ? ['and' as Bit, d(papers.length - 1), 'more' as Bit] : [])], bad: near } : { bits: ['Every paper is there'] };
    const first = papers.find((p) => p.desk); return { state: late || stuck ? 'stop' : 'doing', say: where, also, desk: late || !first ? 'OT / cath lab coordinator' : first.desk, due: late ? o.at : first?.due ?? o.at };
  },
  tests: (r) => {
    if (!r.tests) return null; const list = r.tests; const see = list.filter((t) => t.status === 'reported'); const todo = list.filter((t) => ['advised', 'ordered'].includes(t.status)); const wait = list.filter((t) => t.status === 'taken'); const bad = see.find((t) => t.critical);
    const open = see.length + todo.length + wait.length; const count = list.length > 0 ? `${list.length - open}/${list.length}` : null;
    if (list.length === 0) return { state: 'none', say: ['No test ordered in this stay'] };
    if (bad) return { state: 'stop', say: ['Critical', ': ', d(bad.name), ', ', 'the doctor has not seen it'], count };
    if (open === 0) return { state: 'done', say: ['The doctor has seen every report'], count };
    const parts: Bit[][] = [...(see.length > 0 ? [['Report for the doctor' as Bit, ': ' as Bit, ...names(see.map((t) => t.name))]] : []), ...(todo.length > 0 ? [['To be done' as Bit, ': ' as Bit, ...names(todo.map((t) => t.name))]] : []), ...(wait.length > 0 ? [['Report awaited' as Bit, ': ' as Bit, ...names(wait.map((t) => t.name))]] : [])];
    return { state: isOver(r) ? 'open' : 'doing', say: parts[0], also: parts[1] ? { bits: parts[1] } : null, count };
  },
  opinions: (r) => {
    const open = r.opinions.filter((o) => o.status === 'open'); const said = r.opinions.find((o) => o.answer); const who = (o: Opinion) => [plain(o.doctor), o.speciality].filter(Boolean).join(', ');
    if (r.opinions.length === 0) return isOver(r) ? null : { state: 'none', say: ['Nobody was asked'] };
    if (open.length > 0) return { state: 'doing', say: [d(who(open[0])), ...(open.length > 1 ? ['and' as Bit, d(open.length - 1), 'more' as Bit] : [])], also: { bits: ['Asked', ': ', d(open[0].reason)] }, desk: 'Consultant', staff: open[0].doctor, due: open[0].due, count: `${r.opinions.length - open.length}/${r.opinions.length}` };
    return { state: 'done', say: said ? [d(who(said)), ': ', d(said.answer as string)] : [d(who(r.opinions[0]))], count: `${r.opinions.length}/${r.opinions.length}` };
  },
  insurance: (r, now) => {
    if (r.stay.payer_type === 'cash') return { state: 'na', say: ['Self-pay'] }; if (!r.insurance) return null; const q = r.insurance[0];
    if (!q) return { state: 'open', say: [...(r.stay.payer ? [d(r.stay.payer)] : [PAYER[r.stay.payer_type ?? ''] ?? 'Not known yet who pays']), ', ', 'no request yet'], desk: 'Cashless / PMJAY desk' };
    const kind: Bit[] = [REQUEST_KIND[q.kind] ?? 'Insurance', ': ', d(q.payer)];
    if (q.status === 'to_send') return { state: 'open', say: [...kind, ', ', 'the request is not sent yet'] };
    if (q.status === 'sent') return { state: 'doing', say: [...kind, ...(q.sent_at ? [', ' as Bit, 'no answer for' as Bit, d(span(now - Date.parse(q.sent_at)))] : [])] };
    if (q.status === 'query') return { state: 'stop', say: [d(q.payer), 'asks', ...(q.query ? [': ' as Bit, d(`\u201c${q.query}\u201d`)] : [])], also: { bits: ['The insurer waits for our answer'], bad: true } };
    if (q.status === 'refused') return { state: 'stop', say: [d(q.payer), 'said no'], also: q.note ? { bits: [d(q.note)], bad: true } : null };
    const gap = q.asked && q.given ? q.asked - q.given : 0;
    return { state: 'done', say: [...kind, ', ', 'approved', ...(q.given ? [d(formatRupees(q.given))] : []), ...(q.decided_at ? [day(q.decided_at)] : [])], also: gap > 0 ? { bits: ['The patient pays', d(formatRupees(gap))] } : null };
  },
  needs: (r) => {
    const n = r.requests.length; const g = r.complaints; if (n + g.length === 0) return isOver(r) ? null : { state: 'none', say: ['Nothing is open'] };
    if (g.length > 0) return { state: 'stop', say: ['Complaint', ': ', ABOUT[g[0].about] ?? g[0].about, ...(g[0].detail ? [', ' as Bit, d(`\u201c${g[0].detail}\u201d`)] : [])], also: n > 0 ? { bits: ['Asked for', ': ', ...words(r.requests.slice(0, 3).map((q) => q.name))] } : null, desk: g[0].desk, staff: g[0].staff, due: g[0].due };
    const q = r.requests[0]; return { state: 'doing', say: words(r.requests.slice(0, 3).map((x) => x.name)), also: q.note ? { bits: [d(q.note)] } : null, desk: q.desk, staff: q.staff, due: q.due };
  },
  round: (r) => {
    if (isOver(r) || r.stay.status === 'arrived' || (r.home?.type === DIED && quietBed(r))) return null; const y = r.round; const low = y ? ROUND.filter(([k]) => y[k] <= 3) : []; const fresh = y ? daysFrom(y.at) === 0 : false;
    if (!y) return { state: 'open', say: ['No round done yet'], desk: 'Patient coordinator', mine: false };
    const say: Bit[] = [day(y.at), ', ', d(clock(y.at)), ', ', ...(low.length > 0 ? ['not happy with' as Bit, ': ' as Bit, ...low.flatMap(([, l], i) => [...(i > 0 ? [', ' as Bit] : []), l as Bit])] : ['happy with everything' as Bit])];
    return { state: fresh ? 'done' : 'open', say, also: y.comment ? { bits: [d(`\u201c${y.comment}\u201d`)], bad: low.length > 0 } : null, desk: fresh ? null : 'Patient coordinator' };
  },
  family: (r) => {
    if (isOver(r) || (r.home?.type === DIED && quietBed(r))) return null; const f = r.family; const last = f.told[0]; const inside = f.passes.filter((p) => p.inside).length;
    const passes: Bit[] = f.passes.length > 0 ? [d(f.passes.length), f.passes.length === 1 ? 'pass for the gate' : 'passes for the gate', ...(inside > 0 ? [', ' as Bit, d(inside), 'inside now' as Bit] : [])] : [];
    if (f.people.length === 0) return { state: 'open', say: ['Nobody from the family gets the news yet'], also: passes.length > 0 ? { bits: passes } : null };
    const who = f.people.map((p) => `${p.name} (${p.relation})`); const today = last && daysFrom(last.at) === 0;
    return { state: today ? 'done' : 'open', say: today ? [...names(who, 1), ', ', kindText(last.kind), ', ', d(clock(last.at))] : [...names(who, 1), ', ', 'not told anything today'], also: passes.length > 0 ? { bits: passes } : null };
  },
  home: (r, now) => {
    const h = r.home; const on = r.stay.goes_on ?? h?.planned_on ?? null;
    if (isOver(r)) return { state: 'done', say: [h?.type === DIED ? 'Left the hospital' : leftWord(h?.type), ...(h?.left_at || r.stay.left_at ? [day((h?.left_at ?? r.stay.left_at) as string), ', ' as Bit, d(clock((h?.left_at ?? r.stay.left_at) as string))] : [])], count: h && h.steps.length > 0 ? `${h.steps.filter((x) => x.status !== 'pending').length}/${h.steps.length}` : null };
    if (h && h.status === 'in_progress') {
      const left = h.steps.filter((x) => x.status === 'pending'); const now_ = left.filter((x) => x.started); const count = `${h.steps.length - left.length}/${h.steps.length}`; const over = h.fit_at && h.target ? now - Date.parse(h.fit_at) > h.target * 60_000 : false;
      if (left.length === 0) return { state: 'doing', say: [h.type === DIED ? 'Everything is done: the family can leave' : 'Everything is done: the patient can leave'], count, desk: 'Nursing in-charge', mine: r.can.home };
      const first = [...now_].sort((a, b) => (a.due ?? '').localeCompare(b.due ?? ''))[0] ?? left[0];
      return { state: over || (first.due && Date.parse(first.due) < now) ? 'stop' : 'doing', say: ['Waits for', ': ', first.name, ...(now_.length > 1 ? ['and' as Bit, d(now_.length - 1), 'more' as Bit] : [])], also: h.fit_at ? { bits: [h.type === DIED ? 'Started' : fitWord(h.type), d(span(now - Date.parse(h.fit_at))), ...(h.target ? ['of' as Bit, d(span(h.target * 60_000)), 'allowed' as Bit] : [])], bad: over } : null, count, desk: first.desk, due: first.due, mine: now_.some((x) => x.mine) };
    }
    if (r.stay.status === 'arrived') return null;
    if (!on) return { state: r.stay.day > 1 ? 'stop' : 'open', say: ['No day for going home yet'], desk: 'Nursing in-charge' };
    const n = daysFrom(on); return n < 0 ? { state: 'stop', say: ['Was to go home on', d(dayMonth(on))], desk: 'Nursing in-charge' } : { state: n === 0 ? 'open' : 'later', say: ['Goes home', day(on)], also: n === 0 ? { bits: ['The doctor has not said yet that the patient is fit'] } : null };
  },
};

/** What is done and what waits in this stay, part by part, with the desk that has it. */
export function stayParts(r: StayRoomData, now = Date.now()): PartRow[] {
  return STAY_PARTS.flatMap(([key, label]) => {
    const t = SAY[key](r, now); if (!t) return [];
    const work = r.tasks.filter((x) => TASK[x.code] === key).sort((a, b) => (a.due_at ?? '9').localeCompare(b.due_at ?? '9'))[0]; const own = r.tasks.some((x) => TASK[x.code] === key && x.mine);
    const quiet = t.state === 'done' || t.state === 'na' || t.state === 'none'; const from = !quiet && work && key !== 'op' && key !== 'home' ? { desk: work.desk, staff: work.staff, due: work.due_at } : { desk: quiet ? null : t.desk ?? null, staff: quiet ? null : t.staff ?? null, due: quiet ? null : t.due ?? null };
    return [{ key, label: key === 'home' && r.home?.type === DIED && r.home.status !== 'planned' ? 'Last steps' : label, state: t.state, say: t.say, also: t.also ?? null, count: t.count ?? null, ...from, mine: !quiet && Boolean(t.mine || own) }];
  });
}

/** The part that opens first: what my own desk still has to do, else what is stopped or late, else today's plan. */
export function firstPart(all: PartRow[], now = Date.now()): string | null {
  const open = all.filter((l) => ['open', 'doing', 'stop'].includes(l.state)); const due = (l: PartRow) => (l.due ? Date.parse(l.due) : Infinity); const by = (list: PartRow[]) => [...list].sort((a, b) => due(a) - due(b))[0]?.key ?? null;
  return by(open.filter((l) => l.mine)) ?? by(open.filter((l) => l.state === 'stop' || due(l) <= now)) ?? by(open);
}

/** The way of this stay as one line: came in, in the ward, operation, fit to go home, left. With the days each part took. */
export function stayLine(r: StayRoomData): LineStop[] {
  const s = r.stay; const o = r.op; const over = o ? ['out', 'ended'].includes(o.status) : false; const h = r.home; const left = h?.left_at ?? s.left_at; const fit = h?.fit_at ?? null; const goes = s.goes_on ?? h?.planned_on ?? null;
  const raw: RawStop[] = [
    ...(s.advised_at && s.kind !== 'emergency' ? [{ key: 'advised', label: 'Advised', at: s.advised_at, done: true, sub: dayMonth(s.advised_at) }] : []),
    { key: 'came', label: s.kind === 'emergency' ? 'Emergency' : 'Came in', at: s.arrived_at ?? s.admitted_at, done: true, sub: s.arrived_at ?? s.admitted_at ? `${dayMonth((s.arrived_at ?? s.admitted_at) as string)}, ${clock((s.arrived_at ?? s.admitted_at) as string)}` : null },
    { key: 'ward', label: 'In the ward', at: s.accepted_at ?? (isOver(r) ? s.admitted_at : null), done: Boolean(s.accepted_at) || isOver(r), sub: s.bed },
    ...(o || s.needs_theatre ? [{ key: 'op', label: 'Operation', at: over ? o!.out_at ?? o!.at : null, done: over, sub: o ? `${dayMonth(o.at)}, ${clock(o.at)}` : null }] : []),
    { key: 'fit', label: h?.type === DIED && fit ? 'Died' : h?.type === 'referred_out' && fit ? 'Fit to travel' : h?.type === 'against_advice' && fit ? 'Leaves against advice' : 'Fit to go home', at: fit, done: Boolean(fit) || Boolean(left), sub: fit ? `${dayMonth(fit)}, ${clock(fit)}` : null },
    { key: 'left', label: h?.type === DIED && fit ? (left ? 'Left the hospital' : 'Leaves the hospital') : h?.type === 'referred_out' && fit ? 'To another hospital' : left ? 'Went home' : 'Goes home', at: left, done: Boolean(left), sub: left ? `${dayMonth(left)}, ${clock(left)}` : goes ? dayMonth(goes) : null },
  ];
  return wayOf(raw, !isOver(r), Boolean(r.row?.late));
}
