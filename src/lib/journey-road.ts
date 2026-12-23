/**
 * Turns the 15 journey steps into 5 landmarks for the milestone road: each landmark has one headline, one short line, the
 * days since the landmark before, and its own steps for the detail panel. Pure, so it is tested without a database.
 */
export type JourneyStep = { key: string; label: string; at: string | null; detail: string | null; href: string | null };
export type Landmark = {
  key: 'found' | 'opd' | 'plan' | 'stay' | 'recovery';
  title: string;
  state: 'done' | 'now' | 'ahead';
  headline: string;
  line: string | null;
  gapBefore: string | null;
  anchorAt: string | null;
  steps: JourneyStep[];
};

const GROUPS: { key: Landmark['key']; title: string; steps: string[]; anchor: string }[] = [
  { key: 'found', title: 'Found us', steps: ['enquiry', 'first_call'], anchor: 'enquiry' },
  { key: 'opd', title: 'OPD visits', steps: ['booked', 'confirmed', 'arrived', 'consult', 'tests', 'followup_visit'], anchor: 'arrived' },
  { key: 'plan', title: 'Surgery plan', steps: ['surgery_plan', 'insurance', 'preop_call'], anchor: 'surgery_plan' },
  { key: 'stay', title: 'In hospital', steps: ['admitted', 'ot', 'discharge'], anchor: 'admitted' },
  { key: 'recovery', title: 'Recovery', steps: ['followup'], anchor: 'discharge' },
];

const MIN = 60_000;
const DAY = 86_400_000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** "15 min", "3 h", "1 day", "12 days". */
export function gapText(fromIso: string, toIso: string): string {
  const ms = Math.max(0, Date.parse(toIso) - Date.parse(fromIso));
  if (ms < 60 * MIN) return `${Math.max(1, Math.round(ms / MIN))} min`;
  if (ms < DAY) return `${Math.round(ms / (60 * MIN))} h`;
  const d = Math.round(ms / DAY);
  return `${d} ${d === 1 ? 'day' : 'days'}`;
}

/** "8 Dec", in India time. */
export function dayMonth(iso: string): string {
  const d = new Date(Date.parse(iso) + 330 * MIN);
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]}`;
}

/** From "2 of 4 done, next due 22 Dec": "Next call due 22 Dec", or "Next call 1 day late" once that day has passed. */
export function dueText(detail: string | null | undefined, now = Date.now()): string | null {
  const m = /next due (\d{1,2}) ([A-Z][a-z]{2})/.exec(detail ?? '');
  if (!m) return null;
  const today = new Date(now + 330 * MIN);
  let due = Date.UTC(today.getUTCFullYear(), MONTHS.indexOf(m[2]), Number(m[1]));
  const t0 = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  if (due - t0 > 180 * DAY) due -= 365 * DAY; // a December due date seen in January belongs to last year
  const late = Math.round((t0 - due) / DAY);
  if (late > 0) return `Next call ${late} ${late === 1 ? 'day' : 'days'} late (was due ${m[1]} ${m[2]})`;
  if (late === 0) return 'Next call due today';
  return `Next call due ${m[1]} ${m[2]}`;
}

const before = (s: string | null | undefined, sep: string) => (s ? s.split(sep)[0].trim() : '');
const step = (all: JourneyStep[], key: string) => all.find((s) => s.key === key);

function headlines(key: Landmark['key'], all: JourneyStep[]): { headline: string; line: string | null } {
  const g = (k: string) => step(all, k);
  switch (key) {
    case 'found': {
      const d = g('enquiry')?.detail ?? '';
      const campaign = /campaign: ([^·]+)/.exec(d)?.[1]?.replace(/\s*\(demo\)\s*/, ' ').trim();
      const source = before(d, '·') || 'Enquiry';
      const e = g('enquiry')?.at; const c = g('first_call')?.at;
      return { headline: campaign || source, line: e && c ? `Called back in ${gapText(e, c)}` : e ? 'Not called yet' : null };
    }
    case 'opd': {
      const doctor = /(Dr [^·]+)/.exec(g('booked')?.detail ?? g('followup_visit')?.detail ?? '')?.[1]?.trim();
      const visits = ['arrived', 'followup_visit'].filter((k) => g(k)?.at).length;
      const outcome = g('consult')?.detail;
      return { headline: doctor || (g('booked')?.at ? 'Appointment booked' : 'Not booked yet'), line: visits ? `${visits} ${visits === 1 ? 'visit' : 'visits'}${outcome ? ` · ${outcome}` : ''}` : g('booked')?.at ? 'Not come yet' : null };
    }
    case 'plan': {
      const plan = g('surgery_plan');
      const ins = g('insurance');
      return { headline: plan?.at ? before(plan.detail, '·') || 'Admission advised' : 'Not decided', line: ins?.at ? `Insurance ${ins.detail ?? 'sent'}` : plan?.at ? (g('preop_call')?.at ? 'Ready for admission' : 'Admission date set') : null };
    }
    case 'stay': {
      const a = g('admitted')?.at; const d = g('discharge')?.at; const ot = g('ot');
      const stay = a && d ? `${Math.max(1, Math.round((Date.parse(d) - Date.parse(a)) / DAY))}-day stay` : a ? 'In hospital now' : 'Not admitted';
      return { headline: stay, line: ot?.at ? `Operation on ${dayMonth(ot.at)}` : a ? 'No operation booked' : null };
    }
    case 'recovery': {
      const f = g('followup');
      const calls = f?.detail ? before(f.detail, ',').replace(/ done$/, ' calls done') : null;
      return { headline: g('discharge')?.at ? calls ?? 'At home' : 'After going home', line: dueText(f?.detail) };
    }
  }
}

export function buildRoad(all: JourneyStep[]): Landmark[] {
  const marks = GROUPS.map((gr) => {
    const steps = gr.steps.map((k) => step(all, k)).filter(Boolean) as JourneyStep[];
    const anchorAt = step(all, gr.anchor)?.at ?? null;
    return { gr, steps, anchorAt, ...headlines(gr.key, all) };
  });
  // The landmark in progress is the last one that has begun.
  let now = -1;
  marks.forEach((m, i) => { if (m.anchorAt || m.steps.some((s) => s.at)) now = i; });
  const f = step(all, 'followup');
  const recoveryDone = !!f?.at && !/next due/.test(f.detail ?? '');
  return marks.map((m, i) => {
    const prev = marks.slice(0, i).reverse().find((p) => p.anchorAt)?.anchorAt ?? null;
    const state: Landmark['state'] = i < now || (i === now && i === marks.length - 1 && recoveryDone) ? 'done' : i === now ? 'now' : 'ahead';
    return { key: m.gr.key, title: m.gr.title, state, headline: m.headline, line: m.line, gapBefore: prev && m.anchorAt ? gapText(prev, m.anchorAt) : null, anchorAt: m.anchorAt, steps: m.steps };
  });
}

/** The one-line "where they are now" summary and the next thing to do. */
export function nowSummary(all: JourneyStep[], road: Landmark[]): { where: string; next: JourneyStep | null } {
  const lastDoneIdx = all.reduce((i, s, n) => (s.at ? n : i), -1);
  const next = all.slice(lastDoneIdx + 1).find((s) => !s.at) ?? null;
  const cur = road.find((m) => m.state === 'now') ?? road.filter((m) => m.state === 'done').pop();
  const discharged = step(all, 'discharge')?.at;
  if (discharged) {
    const days = Math.max(0, Math.floor((Date.now() - Date.parse(discharged)) / DAY));
    return { where: `At home, ${days} ${days === 1 ? 'day' : 'days'} after going home`, next: next ?? (road[4]?.state === 'now' ? step(all, 'followup') ?? null : null) };
  }
  if (step(all, 'admitted')?.at) return { where: 'In hospital now', next };
  return { where: cur ? `${cur.title}: ${cur.headline}` : 'New enquiry', next };
}
