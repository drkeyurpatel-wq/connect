/** The links of the chain where a patient can be lost, in words, for the report "Where we lose patients". */
export type Part = 'done' | 'elsewhere' | 'lost' | 'open';
/** What began in a stretch of days: which stretch (0 is the latest), done, still open, lost. */
export type Week = [number, number, number, number];
export type LeakLink = { link: string; total: number; done: number; elsewhere: number; lost: number; open: number; open_money: number | null; lost_money: number | null; reasons: { name: string; n: number }[]; weeks: Week[] };
/** One hospital: for each link in all, done, still open, lost. */
export type LeakHospital = { id: string; name: string; lost_money: number | null; links: Record<string, [number, number, number, number]> };
export type LeakDoctor = { id: string; name: string; place: string | null; link: string; total: number; lost: number; lost_money: number | null };
export type Overview = { from: string; to: string; step: number; money: boolean; links: LeakLink[]; hospitals: LeakHospital[]; doctors: LeakDoctor[]; /** For one hospital: its doctors, most operations advised first. */ surgeons: (Cut & { money: number | null })[]; reasons: { link: string; name: string; n: number; money: number | null }[] };
export type Cut = { id: string; name: string; total: number; done: number; open: number; lost: number };
export type LeakRow = {
  id: string; kind: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; what: string | null; side: string | null; doctor: string | null; place: string; on: string; reason: string | null;
  with: string | null; money: number | null; risk: number | null; stop: string | null; stage: string | null; late: boolean;
};
export type Detail = {
  from: string; to: string; step: number; money: boolean; one: { link: string; total: number; done_money: number | null; open_money: number | null; lost_money: number | null; elsewhere_money: number | null } & Record<Part, number>;
  weeks: Week[]; reasons: { name: string; n: number; part: Part }[]; by: Partial<Record<'hospital' | 'doctor' | 'speciality' | 'side', Cut[]>>; found: number; page: number; size: number; rows: LeakRow[];
};

/** `short`: the head of a column. `list`: the work list where the open ones are worked on. `side`: what else tells them apart. */
export const LEAKS: Record<string, { title: string; short: string; people: string; icon: string; list: string; side: string; done: string; elsewhere: string; lost: string; open: string }> = {
  enquiry: { title: 'Enquiries', short: 'Enquiries', people: 'enquiries', icon: 'leads', list: '/leads', side: 'Where they came from', done: 'took an appointment', elsewhere: 'went elsewhere', lost: 'closed without coming', open: 'still being called' },
  appointment: { title: 'Appointments', short: 'Appointments', people: 'appointments', icon: 'appointments', list: '/appointments', side: 'Kind of appointment', done: 'came', elsewhere: 'went elsewhere', lost: 'did not come', open: 'not marked yet' },
  tests: { title: 'Tests advised', short: 'Tests', people: 'advised tests', icon: 'tests', list: '/diagnostics', side: 'Kind of test', done: 'done here', elsewhere: 'done outside', lost: 'refused', open: 'not done yet' },
  surgery: { title: 'Surgery or admission advised', short: 'Surgery', people: 'surgery patients', icon: 'surgery', list: '/cases', side: 'Who pays', done: 'admitted here', elsewhere: 'went to another hospital', lost: 'said no', open: 'still deciding' },
  visits: { title: 'Return visits and referrals', short: 'Return visits', people: 'return visits', icon: 'opd', list: '/followups', side: 'Kind of visit', done: 'came back', elsewhere: 'went elsewhere', lost: 'not coming', open: 'not come yet' },
  calls: { title: 'Follow-up after going home', short: 'Follow-up', people: 'follow-up calls', icon: 'followups', list: '/followups', side: 'Which call', done: 'spoken to', elsewhere: 'elsewhere', lost: 'could not be reached', open: 'not called yet' },
};
export const PARTS: Part[] = ['done', 'open', 'lost', 'elsewhere'];
export const PERIODS = [['7', '7 days'], ['30', '30 days'], ['90', '90 days']] as const;

/** Whole percent, never shown as 0 when there is someone, or 100 when somebody is missing. */
export function share(n: number, total: number): number {
  if (total <= 0 || n <= 0) return 0;
  if (n >= total) return 100;
  return Math.min(99, Math.max(1, Math.round((100 * n) / total)));
}

/** How strongly a loss is coloured: nothing up to the usual loss of the network, then darker the further it is above. One point more is chance. */
export function heat(lost: number, usual: number): number {
  return lost - usual < 2 ? 0 : Math.min(1, (lost - usual) / 20);
}

export type Out = { key: string; who: string; at: string | null; link: string; hospital: string | null; doctor: string | null; lost: number; usual: number; more: number; money: number | null };
/** How much one patient lost at a step weighs against another when the list is short. */
const WEIGHT: Record<string, number> = { surgery: 8, tests: 2, enquiry: 2, visits: 2, calls: 1, appointment: 1 };
/**
 * Where a hospital or a doctor loses clearly more than all together do at the same step: how many patients more than at the usual rate, and what
 * those were worth. A plain sum of our own numbers, the heaviest first; nobody appears for a difference of chance.
 */
export function standsOut(d: Overview, most = 3): { hospitals: Out[]; doctors: Out[] } {
  const all = new Map(d.links.map((l) => [l.link, l.total > 0 ? (l.lost + l.elsewhere) / l.total : 0]));
  const make = (key: string, who: string, at: string | null, link: string, ids: { hospital?: string; doctor?: string }, total: number, lost: number, money: number | null): Out => {
    const usual = all.get(link) ?? 0; const more = Math.round(lost - usual * total);
    return { key, who, at, link, hospital: ids.hospital ?? null, doctor: ids.doctor ?? null, lost: share(lost, total), usual: Math.round(usual * 100), more, money: money && lost > 0 && more > 0 ? Math.round((money / lost) * more) : null };
  };
  const best = (list: Out[]) => list.filter((o) => o.more >= 3 && o.lost - o.usual >= 2).sort((a, b) => b.more * (WEIGHT[b.link] ?? 1) - a.more * (WEIGHT[a.link] ?? 1)).slice(0, most);
  const hospitals = d.hospitals.length < 2 ? [] : d.hospitals.flatMap((h) => Object.entries(h.links).map(([link, [total, , , lost]]) => make(`${h.id}|${link}`, h.name, null, link, { hospital: h.id }, total, lost, link === 'surgery' ? h.lost_money : null)));
  return { hospitals: best(hospitals), doctors: best(d.doctors.map((x) => make(`${x.id}|${x.link}`, x.name, x.place, x.link, { doctor: x.id }, x.total, x.lost, x.lost_money))) };
}

/** The days a bar stands for: the latest bar ends on the last day, each one before it `step` days earlier. */
export function daysOf(week: number, step: number, to: string, from: string): { from: string; to: string } {
  const day = (n: number) => { const d = new Date(`${to}T12:00:00Z`); d.setUTCDate(d.getUTCDate() - n); return d.toISOString().slice(0, 10); };
  const start = day((week + 1) * step - 1); return { from: start < from ? from : start, to: day(week * step) };
}
