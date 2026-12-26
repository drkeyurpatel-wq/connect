import { clock, dayMonth, daysFrom, dayWord, span } from './due';
import { G_CATEGORY } from './grievance';
import { formatRupeesShort } from './format';
import type { Step } from './ai';
import { plain, STOPS, type StopKey } from './line';

/** The patient chart as the database gives it (crm.chart), and what can be worked out from it: where the patient is, the line, and the summary in words. */
export type Reason = { code: string; text: string; points: number; advice: string | null };
export type OpenItem = {
  id: string; kind: string; stop: StopKey; stage: string; what: string | null; doctor: string | null; state: string | null; state_on: string | null; plan_on: string | null; at: string | null; since: string | null; desk: string | null; staff: string | null; due: string | null; late: boolean; nobody: boolean; tries: number;
  risk: number; reasons: Reason[]; task: string | null; code: string | null; mine: boolean; may: boolean; value: number | null; centre: string;
};
export type LogItem = { at: string; kind: string; part: string; what?: string; note?: string; by?: string; href?: string; tone?: 'bad' | 'warn' };
export type TestItem = { id: string; name: string; kind: string; status: string; advised: string; planned_on: string | null; done: string | null; critical: boolean; place: string | null; next: string | null; note: string | null; doctor: string | null };
export type Ask = { id: string; question: string; answer: string | null; status: string; created_at: string; answered_at: string | null; from_desk: string | null; to_desk: string; from_name: string; answered_by: string | null; mine: boolean };
export type ChartData = {
  ai?: Step[];
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; city: string | null; language: string | null; centre_id: string; mobile: string | null; mobile_masked: string | null; is_training: boolean; died_on?: string | null; merged_into_id: string | null; gone: boolean; card: { tier: string; priority: boolean } | null };
  road: { code: string; name: string; at: string | null }[]; centres: string[]; asks: Ask[]; family: number; open: OpenItem[]; money: boolean; tests: TestItem[] | null; log: LogItem[]; relatives: { id: string; name: string; relation: string | null; age: number | null; sex: string | null }[];
  facts: {
    inside?: { admission: string; bed: string | null; ward: string | null; day: number; goes_on: string | null; since: string; plan: string | null }; in_opd?: { visit: string; token: number; status: string; doctor: string | null; at: string }; home_since?: string;
    theatre?: { id: string; what: string | null; at: string; status: string; room: string | null; out_at: string | null };
    case?: { id: string; what: string | null; doctor?: string | null; advised_at: string; open: boolean; planned_on: string | null; room: string | null; decision: string | null; counsellor: string | null; told_at: string | null; agreed: boolean; amount: number | null; lost: string | null; ticks: Record<string, string> | null; papers: { total: number; ok: number; late: number } | null };
    insurance?: { id: string; status: string; kind: string; payer: string | null; sent_at: string | null; query: string | null; decided_at: string | null; asked: number | null; given: number | null };
    payer_type?: string; payer?: string; doctors?: string[]; source?: string; referrer?: string; first_at?: string; since?: string; visits: number; stays: number; missed: number; last_contact?: string; complaint?: { id: string; what: string; at: string; href: string }; /** Gave 6 or less, and nobody has called yet. */ unhappy?: { id: string; score: number; at: string } | null; next_visit?: { id: string; at: string; doctor: string | null; confirmed: boolean };
    area?: string; pincode?: string; phones?: string[]; agreed_to?: string[];
  };
};

/** A sentence made of fixed words, which can be translated, and of facts, which must not be. */
export type Bit = string | { d: string };
export type Sentence = { bits: Bit[]; strong?: boolean };
const d = (v: string | number | null | undefined): Bit => ({ d: String(v ?? '') });
const ago = (iso: string, now: number) => span(now - Date.parse(iso));
const FINAL = ['closed', 'declined', 'cancelled'];

/** Where the patient is at this moment, in a few words. */
export function whereNow(c: ChartData): Bit[] {
  const f = c.facts; if (c.person.died_on) return ['Died on', d(dayMonth(c.person.died_on))];
  if (f.inside) return f.inside.bed ? ['In bed', d(f.inside.bed), ', ', 'day', d(f.inside.day)] : ['Arrived, waiting for a bed'];
  if (f.in_opd) return ['In the OPD', ', ', 'token', d(f.in_opd.token)];
  const e = c.open.find((o) => o.kind === 'emergency'); if (e) return e.at ? ['Comes as an emergency', ', ', d(clock(e.at))] : ['Comes as an emergency'];
  if (f.home_since && -daysFrom(f.home_since.slice(0, 10)) <= 120) return ['At home since', d(dayMonth(f.home_since))];
  if (f.case?.open) return f.case.planned_on ? ['Comes in', d(dayWord(f.case.planned_on))] : ['At home, no admission date yet'];
  if (f.next_visit) return ['Next visit', d(dayWord(f.next_visit.at))];
  return [f.visits > 0 ? 'Not in the hospital' : 'Has not visited yet'];
}

export type LineStop = { key: string; label: string; sub: string | null; state: 'done' | 'here' | 'late' | 'next' | 'skip'; gap?: string | null };
/** The ten stops with this patient's own dates. A patient without an operation or a stay sees only the stops that concern them. */
export function patientLine(c: ChartData): LineStop[] {
  const f = c.facts; const at = new Map(c.road.map((r) => [r.code, r.at])); at.set('insurance', f.insurance ? f.insurance.decided_at ?? f.insurance.sent_at : null);
  const indoor = Boolean(f.case || f.inside || f.theatre || at.get('bed') || at.get('home')); const insured = Boolean(f.insurance || (f.payer_type && f.payer_type !== 'cash')); const coming = c.open.some((o) => o.kind === 'emergency');
  const stops = STOPS.filter((s) => (['enquiry', 'appointment', 'opd', 'tests', 'followup'].includes(s.key) ? true : indoor ? s.key !== 'insurance' || insured : coming && ['bed', 'home'].includes(s.key)));
  const ONE: Record<string, string> = { enquiry: 'Enquiry', appointment: 'Appointment', surgery: 'Surgery plan' };
  const reached = stops.reduce((m, s, i) => (at.get(s.key) || c.open.some((o) => o.stop === s.key) ? i : m), -1);
  let last: string | null = null;
  return stops.map((s, i) => {
    const open = c.open.filter((o) => o.stop === s.key); const done = at.get(s.key) ?? null; const late = open.some((o) => o.late || o.nobody); const state: LineStop['state'] = open.length > 0 ? (late ? 'late' : 'here') : done ? 'done' : i < reached ? 'skip' : 'next';
    const when = done ? dayMonth(done) : null; const days = done && last ? Math.round((Date.parse(done) - Date.parse(last)) / 86_400_000) : null; const gap = days !== null && days >= 1 && days < 200 ? `${days} d` : null; if (done) last = done;
    return { key: s.key, label: ONE[s.key] ?? s.label, sub: open.length > 1 ? `${open.length} open` : when, state, gap: null, ...(gap ? { before: gap } : {}) } as LineStop & { before?: string };
  }).map((s, i, all) => { const next = all[i + 1] as (LineStop & { before?: string }) | undefined; const { before, ...rest } = s as LineStop & { before?: string }; void before; return { ...rest, gap: next?.before ?? null }; });
}

/** What the record says about this patient, in at most six short sentences: worked out from the facts, so it is never made up. */
export function summary(c: ChartData, now = Date.now()): Sentence[] {
  const f = c.facts; const k = f.case; const out: Sentence[] = []; const add = (bits: Bit[], strong?: boolean) => out.push({ bits, strong }); // The doctor who advised it, not just any doctor the patient has seen.
  const by = k?.doctor ?? (f.doctors?.length === 1 ? f.doctors[0] : null); const doctor = by ? plain(by) : null;
  const e = c.open.find((o) => o.kind === 'emergency'); if (e) add(['Comes as an emergency', ': ', d(e.what), ...(e.at ? ([', ', 'expected at', d(clock(e.at))] as Bit[]) : [])], true);
  if (f.inside) add([f.inside.bed ? 'In bed for' : 'Here for', d(ago(f.inside.since, now)), ...(f.inside.goes_on ? ([', ', daysFrom(f.inside.goes_on) < 0 ? 'was to go home' : 'goes home', d(dayWord(f.inside.goes_on))] as Bit[]) : [', ', 'no day for going home yet'])], !f.inside.goes_on || daysFrom(f.inside.goes_on) < 0);
  if (f.theatre?.out_at && (f.inside || f.home_since)) add([d(f.theatre.what), 'done', d(dayWord(f.theatre.out_at))]);
  else if (f.theatre && f.theatre.status === 'booked') add([d(f.theatre.what), 'booked for', d(dayWord(f.theatre.at))]);
  if (k?.open && !f.inside) {
    add([d(k.what), 'advised', d(dayWord(k.advised_at)), ...(doctor ? (['by', d(doctor)] as Bit[]) : [])]);
    if (!k.told_at) add(['The cost has not been told yet'], true); else if (!k.agreed) add(['The cost was told', d(dayWord(k.told_at)), 'and is not agreed yet']);
    if (k.decision === 'comparing') add(['The family is comparing with another hospital'], true); else if (k.decision === 'thinking') add(['The family is still thinking']);
    if (k.planned_on && daysFrom(k.planned_on) < 0) add(['Did not come in on the planned day'], true); else if (k.planned_on) add(['Comes in', d(dayWord(k.planned_on))]);
  } else if (k?.lost && !f.home_since && !f.inside) add(['Did not go ahead with', d(k.what), ': ', d(k.lost)]);
  if (f.home_since && !f.inside && -daysFrom(f.home_since.slice(0, 10)) <= 120) add(['At home since', d(dayMonth(f.home_since))]);
  const q = f.insurance; const payer = q?.payer ?? 'The insurer';
  if (q?.status === 'query') add([d(payer), 'asks', ': ', d(q.query)], true); else if (q?.status === 'sent' && q.sent_at) add([d(payer), 'has not answered for', d(ago(q.sent_at, now))], now - Date.parse(q.sent_at) > 86_400_000); else if (q?.status === 'to_send') add(['The insurance request has not been sent'], true); else if (q?.status === 'refused') add([d(payer), 'said no'], true); else if ((q?.status === 'approved' || q?.status === 'partly_approved') && (k?.open || f.inside)) add([d(payer), 'has approved', ...(q.given ? [d(formatRupeesShort(q.given))] : [])]);
  const unseen = (c.tests ?? []).filter((t) => t.status === 'reported'); const undone = (c.tests ?? []).filter((t) => !FINAL.includes(t.status) && t.status === 'advised');
  if (unseen.length > 0) add([unseen.some((t) => t.critical) ? 'Critical report the doctor has not seen' : 'Report the doctor has not seen', ': ', d(unseen.slice(0, 3).map((t) => t.name).join(', '))], true);
  if (undone.length > 0) add(['Advised and not done', ': ', d(undone.slice(0, 3).map((t) => t.name).join(', '))]);
  const problem = c.open.find((o) => o.stop === 'followup' && o.stage === 'problem'); if (problem) add(['Told us about a problem at home'], true);
  if (f.last_contact && (k?.open || c.open.some((o) => o.stop === 'enquiry')) && !f.inside) { const n = Math.floor((now - Date.parse(f.last_contact)) / 86_400_000); if (n >= 3) add(['Nobody has spoken to them for', d(`${n} days`)], true); }
  const said = c.log.find((l) => ['call', 'counselling', 'follow_up', 'consultant_callback', 'followup'].includes(l.kind) && l.note); if (said && now - Date.parse(said.at) < 30 * 86_400_000) add(['Last note', d(dayWord(said.at)), ': ', d(`“${said.note}”`)]);
  if (f.complaint) add(['Open complaint', ': ', G_CATEGORY[f.complaint.what] ?? f.complaint.what], true);
  if (f.unhappy) add(['Gave us', d(f.unhappy.score), 'of 10 and waits for a call'], true);
  if (f.next_visit) add(['Next visit', d(dayWord(f.next_visit.at)), ...(f.next_visit.doctor ? (['with', d(plain(f.next_visit.doctor))] as Bit[]) : [])]);
  if (f.missed > 1) add(['Missed', d(f.missed), 'visits before']);
  if (out.length === 0) add([c.open.length > 0 ? 'Nothing unusual. The next step is below' : 'Nothing is open for this patient']);
  // What matters most first, but the first sentence always says where things stand.
  return [out[0], ...out.slice(1).sort((a, b) => Number(Boolean(b.strong)) - Number(Boolean(a.strong)))].slice(0, 6);
}

/** What to do next, taken from the rules that raised the risk, with the open thing each one belongs to. */
export function nextMoves(c: ChartData): { text: string; id: string }[] {
  const seen = new Set<string>(); const out: { text: string; id: string }[] = []; const urgent = c.open.some((x) => x.may && x.kind === 'emergency');
  // While an emergency is on its way, nothing else is suggested.
  for (const o of [...c.open].filter((x) => x.may && (!urgent || x.kind === 'emergency')).sort((a, b) => b.risk - a.risk)) for (const r of [...o.reasons].sort((a, b) => b.points - a.points)) if (r.advice && !seen.has(r.advice)) { seen.add(r.advice); out.push({ text: r.advice, id: o.id }); }
  return out.slice(0, 3);
}
