import { behind } from './behind';
import { formatRupeesShort } from './format';
import type { NumCol } from './num-table';

/** One consultant's numbers, as crm.consultant_grid returns them. */
export type GridRow = {
  consultant_id: string; consultant_name: string; centre_id: string; centre_name: string; speciality_name: string; is_visiting: boolean;
  opd_booked_today: number; opd_seen_today: number; opd_waiting_now: number; inpatients: number; ot_today: number; discharges_planned_today: number; discharges_done_today: number;
  appointments: number; appointments_kept: number; opd_visits: number; advised: number; advised_converted: number; admitted: number; open_cases: number; open_estimate_paise: number | null; open_over_7_days: number;
  long_stay: number; open_complaints: number; round_score: number | null;
  discharges: number; discharge_median_minutes: number | null; fit_marked: number; fit_before_10: number;
  followups_missed: number; feedback_score: number | null; feedback_count: number; review_rating: number | null; review_count: number;
};

/** One centre's numbers, as crm.centre_cockpit returns them. */
export type CentreRow = {
  centre_id: string; centre_name: string; leads: number; leads_contacted: number; appointments: number; opd_visits: number; advised: number; admitted: number;
  beds: number; beds_occupied: number; inpatients: number; long_stay: number; discharges_due_today: number; discharges_in_progress: number; discharges: number; discharge_median_minutes: number | null;
  late_tasks: number; escalated_tasks: number; open_complaints: number; low_reviews_waiting: number; feedback_score: number | null; feedback_count: number;
};

export function percent(part: number, whole: number): string {
  return whole > 0 ? `${Math.round((part / whole) * 100)}%` : '–';
}

/** Minutes as "1 h 20 min". */
export function minutes(m: number | null): string {
  if (m === null || m === undefined) return '–';
  const h = Math.floor(m / 60);
  return h > 0 ? `${h} h ${String(m % 60).padStart(2, '0')} min` : `${m} min`;
}

/** Screens a cockpit number may open. Anything else is refused. */
export const OPEN_TARGETS = ['/appointments', '/opd', '/inpatients', '/ot', '/discharge', '/cases', '/surveys', '/followups', '/beds', '/marketing/reviews', '/marketing', '/complaints', '/cockpit/consultants', '/cockpit/late', '/reports'] as const;

/** A link that sets the centre or consultant filter and then opens a list screen. */
export function openLink(to: string, pick: { centre?: string; consultant?: string }): string {
  const q = new URLSearchParams({ to });
  if (pick.centre) q.set('centre', pick.centre);
  if (pick.consultant) q.set('consultant', pick.consultant);
  return `/cockpit/open?${q.toString()}`;
}

/** The numbers of one place in the days chosen, as crm.cockpit returns them. Empty where there was nothing to measure. */
export type Numbers = Record<string, number | null>;
export type Place = { id: string | null; name: string; now: Numbers; before: Numbers };
export type CockpitData = { from: string; to: string; before_from: string; before_to: string; money: boolean; targets: Record<string, number>; all: Place; hospitals: Place[]; /** Day, enquiries, OPD visits, advised, admitted, operated, gone home. */ days: [string, number, number, number, number, number, number][] };

export type Kind = 'n' | 'minutes' | 'percent' | 'rupees' | 'days' | 'score' | 'stars';
/** `up`: more is better, less is better, or neither (undefined). `target`: the code of its target in Settings. `of`: how many answers stand behind an average. */
export type Metric = { key: string; group: 'Enquiries and OPD' | 'Surgery and admission' | 'Stay' | 'Quality'; label: string; short: string; kind: Kind; up?: boolean; target?: string; /** The list of patients behind it (src/lib/behind.ts). */ list?: string; /** Another screen, where there is no list. */ href?: string; of?: string; help?: string };
export const METRICS: Metric[] = [
  { key: 'leads', group: 'Enquiries and OPD', label: 'New enquiries', short: 'New', kind: 'n', up: true, list: 'leads' },
  { key: 'first_call', group: 'Enquiries and OPD', label: 'Time to first call', short: 'First call', kind: 'minutes', up: false, target: 'FIRST_CALL', help: 'With those who still wait' },
  { key: 'came', group: 'Enquiries and OPD', label: 'Came to the appointment', short: 'Came', kind: 'percent', up: true, list: 'missed' },
  { key: 'opd', group: 'Enquiries and OPD', label: 'OPD visits', short: 'OPD', kind: 'n', up: true, list: 'opd' },
  { key: 'opd_wait', group: 'Enquiries and OPD', label: 'Wait to see the doctor', short: 'Wait', kind: 'minutes', up: false, target: 'OPD_WAIT' },
  { key: 'advised', group: 'Surgery and admission', label: 'Surgery or admission advised', short: 'Advised', kind: 'n', up: true, list: 'advised' },
  { key: 'yes', group: 'Surgery and admission', label: 'Said yes', short: 'Said yes', kind: 'percent', up: true, help: 'Of those who decided' },
  { key: 'admitted', group: 'Surgery and admission', label: 'Admitted', short: 'Admitted', kind: 'n', up: true, list: 'admitted' },
  { key: 'value', group: 'Surgery and admission', label: 'Value of the admissions', short: 'Value', kind: 'rupees', up: true, list: 'converted', help: 'From estimates, not bills' },
  { key: 'operated', group: 'Surgery and admission', label: 'Operations', short: 'Operated', kind: 'n', up: true, list: 'operated' },
  { key: 'cancelled', group: 'Surgery and admission', label: 'Operations cancelled', short: 'Cancelled', kind: 'percent', up: false, list: 'cancelled' },
  { key: 'beds', group: 'Stay', label: 'Beds in use', short: 'Beds', kind: 'percent', href: '/beds', help: 'Of all bed-days' },
  { key: 'stay', group: 'Stay', label: 'Length of stay', short: 'Stay', kind: 'days', list: 'home', help: 'On average' },
  { key: 'home', group: 'Stay', label: 'Went home', short: 'Home', kind: 'n', list: 'home' },
  { key: 'fit', group: 'Stay', label: 'From fit to leaving', short: 'Leaving', kind: 'minutes', up: false, target: 'FIT_TO_HOME', list: 'home' },
  { key: 'feedback', group: 'Quality', label: 'Feedback of patients', short: 'Feedback', kind: 'score', up: true, of: 'feedback_n', list: 'feedback' },
  { key: 'rating', group: 'Quality', label: 'Public reviews', short: 'Reviews', kind: 'stars', up: true, of: 'rating_n', href: '/marketing/reviews' },
  { key: 'complaints', group: 'Quality', label: 'Complaints', short: 'Complaints', kind: 'n', up: false, list: 'complaints' },
  { key: 'in_time', group: 'Quality', label: 'Work done in time', short: 'In time', kind: 'percent', up: true, target: 'IN_TIME', href: '/reports?tab=tasks' },
];
export const metricOf = (key: string): Metric => METRICS.find((m) => m.key === key) as Metric;

/** Minutes as people say them. */
const span = (m: number, tight = false) => (m < 100 ? `${m} min` : `${tight ? (m / 60).toFixed(1) : (m / 60).toFixed(1).replace(/\.0$/, '')} h`);
/** One number in its own unit. `tight`: in a table, where the head of the column says what it is and the digits stand under each other. */
export function show(kind: Kind, v: number | null | undefined, tight = false): string {
  if (v === null || v === undefined) return '–';
  if (tight && kind === 'days') return `${Number(v).toFixed(1)} d`;
  if (tight && kind === 'stars') return Number(v).toFixed(1);
  switch (kind) {
    case 'minutes': return span(v, tight); case 'percent': return `${v}%`; case 'rupees': return formatRupeesShort(v); case 'days': return `${v} days`; case 'score': return Number(v).toFixed(1); case 'stars': return `${Number(v).toFixed(1)} ★`;
    default: return v.toLocaleString('en-IN');
  }
}

export type Move = { text: string; dir: -1 | 0 | 1; tone: 'good' | 'bad' | 'none' };
/**
 * The change against the days before. Counts in per cent, or as a plain difference while they are small; shares in points. It is coloured only
 * when it is more than the chance of a few patients more or less. Nothing is said when there are four times as many as before: then the days
 * before were not written down in full, or the hospital had only started, and a per cent would be a joke.
 */
export function move(m: Pick<Metric, 'kind' | 'up'>, now: number | null | undefined, before: number | null | undefined): Move | null {
  if (now === null || now === undefined || before === null || before === undefined) return null;
  const d = now - before; const dir = d > 0 ? 1 : d < 0 ? -1 : 0; if (dir === 0) return { text: '0', dir, tone: 'none' };
  const count = m.kind === 'n'; const small = count && Math.max(now, before) < 20; if (!small && ['n', 'minutes', 'rupees'].includes(m.kind) && now >= 4 * before) return null;
  const clear = count ? Math.abs(d) >= 2 * Math.sqrt(now + before) : m.kind === 'percent' ? Math.abs(d) >= 5 : m.kind === 'score' || m.kind === 'stars' ? Math.abs(d) >= 0.5 : before > 0 && Math.abs(d) / before >= 0.15;
  const text = small ? String(Math.abs(d)) : m.kind === 'percent' ? `${Math.abs(d)} pt` : m.kind === 'score' || m.kind === 'stars' || m.kind === 'days' ? Math.abs(d).toFixed(1) : `${Math.round((100 * Math.abs(d)) / before)}%`;
  return { text, dir, tone: !clear || m.up === undefined ? 'none' : (dir > 0) === m.up ? 'good' : 'bad' };
}

/** Whether a number misses its target: a little, or by half as much again. */
export function missed(m: Metric, v: number | null | undefined, targets: Record<string, number>): 'bad' | 'warn' | null {
  const t = m.target ? targets[m.target] : undefined; if (t === undefined || v === null || v === undefined || m.up === undefined) return null;
  if (m.up) return v >= t ? null : v < t * 0.75 ? 'bad' : 'warn';
  return v <= t ? null : v > t * 1.5 ? 'bad' : 'warn';
}

export type Changed = { key: string; metric: Metric; good: boolean; weight: number; /** The hospitals it changed in, the clearest first. */ places: { id: string | null; name: string; now: number; before: number }[] };
/** The changes worth a look: larger than chance, one line for each measure with the hospitals it changed in, at most `most` good ones and as many bad ones. */
export function whatChanged(places: Place[], most = 3): Changed[] {
  const all = places.flatMap((p) => METRICS.filter((m) => m.up !== undefined && ['n', 'minutes'].includes(m.kind)).flatMap((metric) => {
    const now = p.now[metric.key]; const before = p.before[metric.key]; const v = move(metric, now, before);
    if (!v || v.tone === 'none' || now === null || before === null || Math.max(now, before) < 10) return [];
    const weight = metric.kind === 'n' ? Math.abs(now - before) / Math.sqrt(now + before) : Math.abs(now - before) / Math.max(1, before) * 4;
    return [{ metric, good: v.tone === 'good', weight, place: { id: p.id, name: p.name, now, before } }];
  })).sort((a, b) => b.weight - a.weight);
  const lines: Changed[] = [];
  for (const c of all) { const key = `${c.metric.key}|${c.good}`; const line = lines.find((l) => l.key === key); if (!line) lines.push({ key, metric: c.metric, good: c.good, weight: c.weight, places: [c.place] }); else if (line.places.length < 3) line.places.push(c.place); }
  return [...lines.filter((c) => !c.good).slice(0, most), ...lines.filter((c) => c.good).slice(0, most)];
}

const total = (r: GridRow[], v: (x: GridRow) => number) => r.reduce((t, x) => t + (Number(v(x)) || 0), 0); const share = (a: number, b: number) => (b > 0 ? Math.round((100 * a) / b) : null);
/** The columns of the doctors' table. What a share is made of stands under it, so nobody is judged on two patients. Every number opens its patients. */
export const doctorCols = (days: Record<string, string>): NumCol<GridRow>[] => { const of = (list: string) => (r: GridRow) => behind(list, { days, centre: r.centre_id, doctor: r.consultant_id }); return [
  { key: 'opd', group: 'OPD', label: 'Visits', v: (r) => r.opd_visits, href: of('opd'), bar: true },
  { key: 'came', group: 'OPD', label: 'Came', kind: 'percent', help: 'Of those with an appointment', v: (r) => share(r.appointments_kept, r.appointments), sub: (r) => (r.appointments ? `of ${r.appointments}` : null), total: (r) => share(total(r, (x) => x.appointments_kept), total(r, (x) => x.appointments)), href: of('missed'), desk: true },
  { key: 'advised', group: 'Surgery and admission', label: 'Advised', v: (r) => r.advised, href: of('advised'), bar: true },
  { key: 'converted', group: 'Surgery and admission', label: 'Admitted', kind: 'percent', help: 'Of those advised in these days', v: (r) => share(r.advised_converted, r.advised), sub: (r) => (r.advised ? `${r.advised_converted} of them` : null), total: (r) => share(total(r, (x) => x.advised_converted), total(r, (x) => x.advised)), href: of('converted') },
  { key: 'open', group: 'Surgery and admission', label: 'Deciding', v: (r) => r.open_cases, sub: (r) => (r.open_estimate_paise ? formatRupeesShort(Number(r.open_estimate_paise)) : null), href: of('open') },
  { key: 'old', group: 'Surgery and admission', label: 'Over 7 days', v: (r) => r.open_over_7_days, bad: (r) => r.open_over_7_days > 5, href: of('old'), desk: true },
  { key: 'inside', group: 'Stay', label: 'In bed now', v: (r) => r.inpatients, sub: (r) => (r.long_stay > 0 ? `${r.long_stay} long` : null), href: of('inside') },
  { key: 'home', group: 'Stay', label: 'Went home', v: (r) => r.discharges, href: of('home') },
  { key: 'leaving', group: 'Stay', label: 'Leaving', kind: 'minutes', help: 'From fit to go home until they left', v: (r) => r.discharge_median_minutes, href: of('home'), desk: true },
  { key: 'early', group: 'Stay', label: 'Fit by 10 am', kind: 'percent', v: (r) => share(r.fit_before_10, r.fit_marked), total: (r) => share(total(r, (x) => x.fit_before_10), total(r, (x) => x.fit_marked)), desk: true },
  { key: 'missed', group: 'After', label: 'Not reached', help: 'Calls after going home that reached nobody', v: (r) => r.followups_missed, bad: (r) => r.followups_missed > 2, href: of('unreached') },
  { key: 'feedback', group: 'After', label: 'Feedback', kind: 'score', v: (r) => r.feedback_score, sub: (r) => (r.feedback_count ? `${r.feedback_count} asked` : null), href: of('feedback') },
  { key: 'rating', group: 'After', label: 'Reviews', kind: 'stars', v: (r) => r.review_rating, sub: (r) => (r.review_count ? String(r.review_count) : null), href: (r) => openLink('/marketing/reviews', { centre: r.centre_id, consultant: r.consultant_id }), desk: true },
]; };
