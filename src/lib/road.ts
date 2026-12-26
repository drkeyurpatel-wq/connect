import { clock, dayMonth, daysFrom, dayWord, span } from './due';
import { formatRupeesShort } from './format';
import { plain, type StopKey } from './line';
import type { Bit, ChartData, LogItem, OpenItem } from './patient-chart';

/** What a landmark of the patient's line says when somebody taps it: one headline, the few facts that matter, what is open there, and what happened. */
export type Mark = { head: Bit[]; facts: [string, Bit[]][]; open: OpenItem[]; log: LogItem[] };

const OF: Record<string, StopKey> = {
  enquiry: 'enquiry', asked_again: 'enquiry', call: 'enquiry', booked: 'appointment', missed: 'appointment', appt_cancelled: 'appointment', visit: 'opd', unseen: 'opd', video_visit: 'opd', video_unseen: 'opd', video_missed: 'appointment', opinion: 'opd', session_done: 'opd', session_missed: 'opd', check_done: 'opd', check_missed: 'opd', report: 'tests', test_declined: 'tests',
  advised: 'surgery', lost: 'surgery', cost: 'surgery', counselling: 'surgery', follow_up: 'surgery', consultant_callback: 'surgery', insurer_sent: 'insurance', insurer_asked: 'insurance', insurer_approved: 'insurance', insurer_partly_approved: 'insurance', insurer_refused: 'insurance', insurer_withdrawn: 'insurance',
  emergency: 'bed', emergency_missed: 'bed', admitted: 'bed', operated: 'theatre', op_cancelled: 'theatre', went_home: 'home', left: 'home', moved_on: 'home', died: 'home', followup: 'followup', survey: 'followup', home_visit: 'followup', complaint: 'followup',
};
const INSURER: Record<string, string> = { to_send: 'Request not sent yet', sent: 'With the insurer', query: 'The insurer has a question', approved: 'Approved', partly_approved: 'Partly approved', refused: 'Refused', withdrawn: 'Taken back' };
const THEATRE: Record<string, string> = { booked: 'Booked', sent_for: 'Sent for', in_ot: 'In theatre', anaesthesia: 'In theatre', started: 'Operation going on', ended: 'Operation over', out: 'Operation done' };
const TEST: Record<string, string> = { advised: 'not done yet', ordered: 'to do now', taken: 'report awaited', reported: 'doctor to see', seen: 'tell the patient', closed: 'seen by the doctor', declined: 'does not want it', cancelled: 'cancelled' };
const DECISION: Record<string, string> = { thinking: 'Still thinking', comparing: 'Comparing with another hospital', declined: 'Does not want it', date_given: 'Agreed to a date' };
const d = (v: string | number | null | undefined): Bit => ({ d: String(v ?? '') });
const day = (iso: string): Bit => { const w = dayWord(iso); return /^(today|tomorrow|yesterday)$/.test(w) ? w : d(w); };
const at = (iso: string): Bit[] => (clock(iso) === '12:00 am' ? [day(iso)] : [day(iso), ', ', d(clock(iso))]);

/** The landmarks of one patient. Only the present story counts: what lies before a break of two months belongs to an earlier one. */
export function landmarks(c: ChartData): Partial<Record<StopKey, Mark>> {
  const f = c.facts; const from = f.since ? Date.parse(f.since) - 86_400_000 : 0; const log = c.log.filter((l) => Date.parse(l.at) >= from); const of = (k: StopKey) => log.filter((l) => OF[l.kind] === k); const last = (...kinds: string[]) => log.find((l) => kinds.includes(l.kind)); const first = (kind: string) => log.filter((l) => l.kind === kind).pop();
  const out: Partial<Record<StopKey, Mark>> = {};
  const add = (key: StopKey, head: Bit[], facts: ([string, Bit[]] | null | false | undefined)[]) => { const open = c.open.filter((o) => o.stop === key); const rows = of(key); if (head.length + open.length + rows.length > 0) out[key] = { head, facts: facts.filter((x): x is [string, Bit[]] => Boolean(x)), open, log: rows }; };

  const asked = first('enquiry'); const called = asked ? log.filter((l) => l.kind === 'call' && Date.parse(l.at) >= Date.parse(asked.at)).pop() : undefined;
  add('enquiry', f.referrer ? ['Sent by', d(plain(f.referrer))] : f.source ? [f.source] : [], [f.first_at ? ['First contact', [day(f.first_at)]] : null, asked && called ? ['Called after', [d(span(Date.parse(called.at) - Date.parse(asked.at)))]] : null, asked?.note ? ['Asked about', [d(asked.note)]] : null]);

  const n = f.next_visit; const booked = first('booked');
  add('appointment', n ? ['Next visit', ...at(n.at)] : booked?.what ? ['Visit booked for', ...at(booked.what)] : [], [n?.doctor ? ['Doctor', [d(plain(n.doctor))]] : null, n ? ['Confirmed', [n.confirmed ? 'yes' : 'not yet']] : null, f.missed > 0 ? ['Did not come', [d(f.missed), f.missed === 1 ? 'time' : 'times']] : null]);

  const v = last('visit', 'video_visit');
  add('opd', f.in_opd ? ['In the OPD', ', ', 'token', d(f.in_opd.token)] : v?.what ? [v.what] : f.visits > 0 ? ['Seen by the doctor'] : [], [f.visits > 0 ? ['Visits', [d(f.visits)]] : null, v ? ['Last visit', [day(v.at)]] : null, v?.by ? ['Doctor', [d(plain(v.by))]] : null, v?.note ? ['The doctor wrote', [d(v.note)]] : null]);

  const tests = (c.tests ?? []).filter((t) => t.status !== 'cancelled' && Date.parse(t.advised) >= from); const todo = tests.filter((t) => !['closed', 'declined'].includes(t.status));
  add('tests', tests.length === 0 ? [] : todo.length > 0 ? [`${todo.length} of ${tests.length}`, 'still open'] : ['All tests are settled'], [...(todo.length > 0 ? todo : tests).slice(0, 4).map((t): [string, Bit[]] => [t.name, [TEST[t.status] ?? t.status]])]);

  const k = f.case;
  add('surgery', k ? [d(k.what ?? '')].filter((x) => (x as { d: string }).d) : [], k ? [['Advised', [day(k.advised_at)]], ['Cost told', [k.told_at ? day(k.told_at) : 'not yet']], ['The family', [k.lost ? k.lost : k.agreed ? 'agreed to the cost' : DECISION[k.decision ?? ''] ?? 'has not decided']], k.planned_on ? ['Comes in', [day(k.planned_on)]] : null, k.papers && k.papers.total > 0 ? ['Papers', [d(`${k.papers.ok} / ${k.papers.total}`)]] : null, k.amount ? ['Cost', [d(formatRupeesShort(k.amount))]] : null] : []);

  const q = f.insurance;
  add('insurance', q ? [INSURER[q.status] ?? 'Insurance'] : [], q ? [q.payer ? ['Insurer', [d(q.payer)]] : null, q.sent_at ? ['Sent', at(q.sent_at)] : null, q.decided_at ? ['Answer', at(q.decided_at)] : null, q.asked ? ['Asked for', [d(formatRupeesShort(q.asked))]] : null, q.given ? ['Approved', [d(formatRupeesShort(q.given))]] : null, q.status === 'query' && q.query ? ['The question', [d(q.query)]] : null] : []);

  const b = f.inside; const came = last('admitted'); const gone = last('went_home') ?? last('left') ?? last('moved_on');
  add('bed', b ? (b.bed ? ['In bed', d(b.bed), ', ', 'day', d(b.day)] : ['Arrived, waiting for a bed']) : came && gone ? [d(Math.max(1, Math.round((Date.parse(gone.at) - Date.parse(came.at)) / 86_400_000))), 'days in hospital'] : [], [came || b ? ['Came in', at((b?.since ?? came?.at) as string)] : null, b?.ward ? ['Ward', [d(b.ward)]] : came?.what ? ['Bed', [d(came.what)]] : null, b ? [b.goes_on && daysFrom(b.goes_on) < 0 ? 'Was to go home' : 'Goes home', [b.goes_on ? day(b.goes_on) : 'no day yet']] : null, b ? ['Plan for today', [b.plan ? d(b.plan) : 'not written']] : null]);

  const t = f.theatre;
  add('theatre', t ? [THEATRE[t.status] ?? 'Theatre'] : [], t ? [t.what ? ['Operation', [d(t.what)]] : null, ['Time', at(t.at)], t.room ? ['Theatre', [d(t.room)]] : null, t.out_at ? ['Out of theatre', at(t.out_at)] : null] : []);

  add('home', c.person.died_on ? ['Died on', d(dayMonth(c.person.died_on))] : f.home_since ? ['At home since', d(dayMonth(f.home_since))] : b?.goes_on ? [daysFrom(b.goes_on) < 0 ? 'Was to go home' : 'Goes home', day(b.goes_on)] : [], [gone ? ['Left', at(gone.at)] : null]);

  const calls = log.filter((l) => l.kind === 'followup'); const next = c.open.filter((o) => o.stop === 'followup' && o.plan_on).map((o) => o.plan_on as string).sort()[0]; const mark = last('survey');
  add('followup', calls.length > 0 ? [d(calls.length), calls.length === 1 ? 'follow-up done' : 'follow-ups done'] : next ? ['Next follow-up', day(next)] : [], [calls.length > 0 && next ? ['Next follow-up', [day(next)]] : null, mark?.what ? ['Feedback', [d(`${mark.what} / 10`)]] : null]);
  return out;
}
