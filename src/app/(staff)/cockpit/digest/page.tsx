import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PrintButton } from '@/components/shared/PrintButton';
import { HospitalRow } from '@/components/hq/HospitalRow';
import { Facts } from '@/components/hq/List';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { EVENT, eventNote, holdOf, theatreState, type Brief, type BriefComing, type BriefComplaint, type BriefEvent, type BriefHospital, type BriefStay, type BriefTheatre, type Missing } from '@/lib/brief';
import { clock, dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { G_CATEGORY, G_SEVERITY } from '@/lib/grievance';
import { PAYER, place, plain, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const n = (v: number) => v.toLocaleString('en-IN');
const longDay = (d: string) => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(`${d}T12:00:00+05:30`));
const Name = ({ r }: { r: { name: string; h1?: string | null; age?: number | null; sex?: string | null } }) => <PatientCell name={r.name} h1={r.h1 ?? ''} age={sexAge(r.age, r.sex)} />;
const Two = ({ a, b, bad }: { a: React.ReactNode; b?: React.ReactNode; bad?: boolean }) => <span className="block"><span className={cx('block', bad && 'font-semibold text-red-700')}>{a}</span>{b ? <span className="block text-xs text-slate-500">{b}</span> : null}</span>;

/** What is still open for an operation or an admission: the first two by name with their desk, and how many more. */
function Miss({ m, day }: { m: Missing; day?: boolean }) {
  if (m.total === 0) return <span className={day ? 'font-semibold text-red-700' : 'text-slate-600'}>No papers started</span>;
  if (m.open === 0) return <span className="font-medium text-emerald-800">All ready</span>;
  return <span className="block">{m.first.map((x) => <span key={x.name} className="block leading-snug"><span className={x.late ? 'font-semibold text-red-700' : ''}>{x.name}</span>{x.desk ? <span className="text-xs text-slate-500">, <span>{x.desk}</span></span> : null}</span>)}{m.open > m.first.length ? <span className="block text-xs text-slate-500">+ <span data-keep-words>{m.open - m.first.length}</span> <span>more</span></span> : null}</span>;
}
/** What holds the patient, whose turn it is and since when. */
function Holds({ s, now }: { s: BriefStay; now: number }) {
  const h = holdOf(s.hold, s); const since = s.hold?.since ? Date.parse(s.hold.since) : null; const on = s.hold?.on ?? null;
  const more = [h.desk, on ? `${dayMonth(on, now)}, ${clock(on)}` : null, since && now - since > 60_000 ? `for ${span(now - since)}` : null].filter(Boolean).join(', ');
  return <Two a={h.text} b={more || (h.clear ? null : s.plan)} bad={!h.clear} />;
}

/** One part of the brief: its name, how many, one line about it, and the rows. */
function Part({ id, title, count, note, children }: { id: string; title: string; count: number; note?: React.ReactNode; children: React.ReactNode }) {
  return <section id={id} aria-label={title} className="mt-5 scroll-mt-20 print:mt-3"><h2 className="flex flex-wrap items-baseline gap-x-2 text-name font-semibold"><span>{title}</span><span className="tabular-nums text-slate-500" data-keep-words>{n(count)}</span>{note ? <span className="text-xs font-normal text-slate-600">{note}</span> : null}</h2><div className="[&>*]:mt-1.5">{children}</div></section>;
}

/** The morning brief: for one hospital every patient a head should ask about, on one printed page; for the network the numbers of each hospital. */
export default async function MorningBrief() {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cockpit.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null;
  const got = await createClient().schema('crm').rpc('brief', { p_centre: centre }); const d = got.data as Brief | null; const now = Date.now();
  if (got.error || !d || !d.hospitals?.length) return <div><SubHead back="Daily huddle" backTo="/huddle" title="Morning brief" /><div className="mt-3"><Failed /></div></div>;
  const h = d.one ? d.hospitals[0] : null;
  return (
    <div className="print:text-[10px]">
      <style>{'@page { size: A4 landscape; margin: 9mm }'}</style>
      <SubHead back="Daily huddle" backTo="/huddle" title="Morning brief" note={<span data-keep-words>{`${h ? place(h.name) : 'All hospitals'}, ${longDay(d.day)}, ${clock(now)}`}</span>}>
        <Link href="/huddle" className={cx(btn('quiet'), 'print:hidden')}>Open the huddle</Link>{h ? <PrintButton kind="plain" /> : null}
      </SubHead>
      {h ? <One d={d} h={h} now={now} /> : <All d={d} now={now} />}
    </div>
  );
}

const EVENTS: TCol<BriefEvent>[] = [
  { key: 'what', label: 'What happened', w: 210, cell: (e) => <Chip tone={EVENT[e.code]?.tone}>{EVENT[e.code]?.label ?? e.code}</Chip> }, { key: 'who', label: 'Patient', w: 210, main: true, cell: (e) => <Name r={e} /> },
  { key: 'for', label: 'In for', cell: (e) => (e.what ? <span data-keep-words>{e.what}</span> : null) }, { key: 'more', label: 'More', w: 200, cell: (e) => { const t = eventNote(e); return t ? <span data-keep-words>{t}</span> : null; } }, { key: 'doctor', label: 'Doctor', w: 170, cell: (e) => (e.doctor ? <span data-keep-words>{plain(e.doctor)}</span> : null) },
  { key: 'at', label: 'When', w: 120, right: true, cell: (e) => (e.at ? <span data-keep-words>{`${dayMonth(e.at)}, ${clock(e.at)}`}</span> : null) },
];
const at = (e: BriefEvent) => (e.kind === 'stay' ? `/inpatients/${e.id}` : e.kind === 'theatre' ? `/ot?open=theatre:${e.id}` : e.kind === 'order' ? `/diagnostics?open=order:${e.id}` : e.pid ? `/people/${e.pid}` : null);

function One({ d, h, now }: { d: Brief; h: BriefHospital; now: number }) {
  const events = (d.events ?? []).filter((e) => e.code !== 'emergency'); const emergencies = (d.events ?? []).filter((e) => e.code === 'emergency'); const home = (d.stays ?? []).filter((s) => s.home); const long = (d.stays ?? []).filter((s) => !s.home); const theatre = d.theatre ?? []; const coming = d.coming ?? []; const complaints = d.complaints ?? [];
  const theatreCols: TCol<BriefTheatre>[] = [
    { key: 'at', label: 'Time', w: 110, cell: (t) => <Two a={<span data-keep-words>{clock(t.at)}</span>} b={<span data-keep-words>{t.room}</span>} /> }, { key: 'who', label: 'Patient', w: 210, main: true, cell: (t) => <Name r={t} /> },
    { key: 'what', label: 'Operation', cell: (t) => <Two a={<span data-keep-words>{t.what ?? '–'}</span>} b={t.emergency ? 'Emergency' : null} /> }, { key: 'doctor', label: 'Surgeon', w: 170, cell: (t) => <span data-keep-words>{plain(t.doctor) || '–'}</span> },
    { key: 'state', label: 'Now', w: 110, cell: (t) => { const s = theatreState(t, now); return <Chip tone={s.tone}>{s.label}</Chip>; } }, { key: 'miss', label: 'Still missing', w: 300, cell: (t) => (!t.miss || theatreState(t, now).label === 'Done' ? null : <Miss m={t.miss} day />) },
  ];
  const comingCols: TCol<BriefComing>[] = [
    { key: 'on', label: 'Day', w: 110, cell: (c) => <Two a={c.on === d.day ? 'Today' : 'Tomorrow'} b={c.here ? 'Is here' : null} /> }, { key: 'who', label: 'Patient', w: 210, main: true, cell: (c) => <Name r={c} /> }, { key: 'what', label: 'For', cell: (c) => <span data-keep-words>{c.what ?? '–'}</span> },
    { key: 'doctor', label: 'Doctor', w: 170, cell: (c) => <span data-keep-words>{plain(c.doctor) || '–'}</span> }, { key: 'pay', label: 'Who pays, bed', w: 130, cell: (c) => <Two a={PAYER[c.payer ?? ''] ?? '–'} b={c.bed ? <span data-keep-words>{c.bed}</span> : 'No bed kept'} /> }, { key: 'miss', label: 'Still missing', w: 300, cell: (c) => <Miss m={c.miss} day={c.on === d.day} /> },
  ];
  const stayCols = (kind: 'home' | 'long'): TCol<BriefStay>[] => [
    { key: 'bed', label: 'Bed', w: 110, cell: (s) => <Two a={<span className="font-semibold" data-keep-words>{s.bed ?? '–'}</span>} b={<span data-keep-words>{s.ward}</span>} /> }, { key: 'who', label: 'Patient', w: 210, main: true, cell: (s) => <Name r={s} /> }, { key: 'what', label: 'In for', cell: (s) => <span data-keep-words>{s.what ?? '–'}</span> },
    { key: 'doctor', label: 'Doctor', w: 170, cell: (s) => <span data-keep-words>{plain(s.doctor) || '–'}</span> },
    kind === 'home' ? { key: 'steps', label: 'Steps done', w: 130, cell: (s) => (s.leaving && s.steps && s.steps.total > 0 ? <Two a={<span className="tabular-nums" data-keep-words>{`${s.steps.done} / ${s.steps.total}`}</span>} b={s.fit ? <><span>fit since</span> <span data-keep-words>{clock(s.fit)}</span></> : null} /> : <span className="font-semibold text-amber-800">Not marked fit yet</span>) }
      : { key: 'day', label: 'Day', w: 130, cell: (s) => <Two a={<><span>Day</span> <span data-keep-words>{s.day}</span></>} b={s.planned ? <><span>planned</span> <span data-keep-words>{s.planned}</span></> : s.expected ? <><span>expected home</span> <span data-keep-words>{dayMonth(s.expected, now)}</span></> : null} /> },
    { key: 'hold', label: 'What holds the patient', w: 300, cell: (s) => <Holds s={s} now={now} /> },
  ];
  const complaintCols: TCol<BriefComplaint>[] = [
    { key: 'since', label: 'Open for', w: 110, cell: (c) => <span className={c.due && Date.parse(c.due) < now ? 'font-semibold text-red-700' : ''} data-keep-words>{span(now - Date.parse(c.at))}</span> }, { key: 'who', label: 'From', w: 210, main: true, cell: (c) => <PatientCell name={c.name} h1={c.h1 ?? c.ref} /> },
    { key: 'detail', label: 'Complaint', cell: (c) => <Two a={<span className="line-clamp-2" data-keep-words>{c.detail ?? '–'}</span>} b={G_CATEGORY[c.category]} /> }, { key: 'severity', label: 'How serious', w: 170, cell: (c) => <Chip tone={c.severity === 'critical' ? 'bad' : c.severity === 'major' ? 'warn' : undefined}>{G_SEVERITY[c.severity] ?? c.severity}</Chip> },
    { key: 'with', label: 'With', w: 170, cell: (c) => (c.with ? <span data-keep-words>{plain(c.with)}</span> : <span className="font-semibold text-red-700">Nobody yet</span>) },
  ];
  return (
    <>
      <div className="print:hidden"><Facts items={[
        { label: 'Since yesterday', value: n(events.length), note: <><span data-keep-words>{emergencies.length}</span> <span>emergency admissions</span></>, tone: events.length > 0 ? 'bad' : undefined, href: '#since' }, { label: 'Operations today', value: n(h.theatre), href: '#theatre' },
        { label: 'Coming in', value: n(h.coming), note: h.not_ready > 0 ? <span className="font-semibold text-red-700"><span data-keep-words>{h.not_ready}</span> <span>not ready</span></span> : 'today and tomorrow', href: '#coming' }, { label: 'Going home today', value: n(h.going), href: '#home' }, { label: 'Staying longer', value: n(h.long), note: 'than planned', tone: h.long > 0 ? 'warn' : undefined, href: '#long' },
        { label: 'Complaints open', value: n(h.complaints), note: h.complaints_late > 0 ? <span className="font-semibold text-red-700"><span data-keep-words>{n(h.complaints_late)}</span> <span>past their time</span></span> : undefined, href: '#complaints' }, { label: 'Late work', value: n(h.work), note: 'all desks', href: '#work' },
      ]} /></div>

      <Part id="since" title="Since yesterday" count={events.length} note="Deaths, critical reports, intensive care, patients who came back, operations that did not happen">
        <Table cols={EVENTS} rows={events} href={at} none="Nothing of this kind since yesterday." />
        {emergencies.length > 0 ? <Panel><p className="flex flex-wrap items-center gap-x-1.5 gap-y-1 px-3 py-2 text-xs"><b className="mr-1 font-semibold"><span data-keep-words>{emergencies.length}</span> <span>{emergencies.length === 1 ? 'emergency admission' : 'emergency admissions'}</span></b>{emergencies.map((e) => <Link key={e.id} href={`/inpatients/${e.id}`} className="rounded bg-slate-100 px-1.5 py-1 hover:bg-teal-100" data-keep-words>{e.name}{e.extra ? <span className="text-slate-500"> {e.extra}</span> : null}</Link>)}</p></Panel> : null}
      </Part>
      <Part id="theatre" title="Operations today" count={theatre.length}><Table cols={theatreCols} rows={theatre} href={(t) => `/ot?open=theatre:${t.id}`} none="No operation is booked for today." /></Part>
      <Part id="coming" title="Coming in today and tomorrow" count={coming.length} note="Those with something late stand first"><Table cols={comingCols} rows={coming} href={(c) => `/cases/${c.id}`} none="No admission is booked for today or tomorrow." /></Part>
      <Part id="home" title="Going home today" count={home.length}><Table cols={stayCols('home')} rows={home} href={(s) => `/inpatients/${s.id}`} none="Nobody is expected to go home today." /></Part>
      <Part id="long" title="Staying longer than planned" count={long.length} note="Ask the doctor about each on the round"><Table cols={stayCols('long')} rows={long} href={(s) => `/inpatients/${s.id}`} none="Nobody stays longer than planned." /></Part>
      <Part id="complaints" title="Complaints" count={h.complaints} note={h.complaints > complaints.length ? <><span>The first</span> <span data-keep-words>{complaints.length}</span>. <Link href="/cockpit/list?of=complaints_open&days=30&tab=huddle" className="font-medium text-teal-800 hover:underline print:hidden">Open all</Link></> : undefined}>
        <Table cols={complaintCols} rows={complaints} href={(c) => (c.pid ? `/people/${c.pid}` : null)} none="No complaint is open." /></Part>
      <Part id="work" title="Late work" count={h.work} note="Steps past the time allowed, desk by desk"><Work d={d} now={now} /></Part>
    </>
  );
}

/** The late work of each desk with its oldest step; the desk opens its late list. */
function Work({ d, now }: { d: Brief; now: number }) {
  if (d.work.length === 0) return <Panel><p className="px-4 py-6 text-center text-grid text-slate-600">Nothing is late.</p></Panel>;
  return <Panel className="overflow-hidden"><ul className="cells grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6">{d.work.map((w) => <li key={w.id ?? 'none'} className="bg-white"><Link href={w.id ? `/cockpit/late?desk=${w.id}` : '/cockpit/late'} className="block h-full px-3 py-2 hover:bg-slate-50"><span className="block text-xs text-slate-600">{w.desk ?? 'Nobody named'}</span><span className="text-num font-semibold tabular-nums" data-keep-words>{n(w.n)}</span>{w.oldest ? <span className="block text-xs text-slate-500"><span>oldest</span> <span data-keep-words>{span(now - Date.parse(w.oldest))}</span></span> : null}</Link></li>)}</ul></Panel>;
}

const COLS: { key: keyof BriefHospital; label: string; sub?: (h: BriefHospital) => string | null; bad?: (h: BriefHospital) => boolean }[] = [
  { key: 'events', label: 'Since yesterday', sub: (h) => (h.emergencies > 0 ? `${n(h.emergencies)} emergencies` : null) }, { key: 'theatre', label: 'Operations' }, { key: 'coming', label: 'Coming in', sub: (h) => (h.not_ready > 0 ? `${n(h.not_ready)} not ready` : null), bad: (h) => h.not_ready > 0 },
  { key: 'going', label: 'Going home' }, { key: 'long', label: 'Staying longer' }, { key: 'complaints', label: 'Complaints', sub: (h) => (h.complaints_late > 0 ? `${n(h.complaints_late)} past time` : null), bad: (h) => h.complaints_late > 0 }, { key: 'work', label: 'Late work' },
];
/** The network: how much each hospital has to talk about. Pressing one opens its names. */
function All({ d, now }: { d: Brief; now: number }) {
  return (
    <>
      <Panel className="mt-3 overflow-hidden">
        <PanelHead title="Hospital by hospital" note="Tap a hospital to open its patients." />
        <table className="hidden w-full text-grid md:table"><thead><tr className="border-b border-line bg-slate-50 text-xs text-slate-600"><th className="px-3 py-2 text-left font-medium">Hospital</th>{COLS.map((c) => <th key={c.key} className="px-3 py-2 text-right font-medium">{c.label}</th>)}</tr></thead>
          <tbody>{d.hospitals.map((h) => <HospitalRow key={h.id} id={h.id}><td className="px-3 py-1.5 font-semibold" data-keep-words>{place(h.name)}</td>{COLS.map((c) => <td key={c.key} className="h-11 px-3 text-right leading-tight"><span className="tabular-nums" data-keep-words>{n(h[c.key] as number)}</span>{c.sub?.(h) ? <span className={cx('block text-tiny', c.bad?.(h) ? 'text-red-700' : 'text-slate-500')} data-keep-words>{c.sub(h)}</span> : null}</td>)}</HospitalRow>)}</tbody></table>
        <table className="block w-full text-grid md:hidden"><tbody className="block">{d.hospitals.map((h) => <HospitalRow key={h.id} id={h.id}><td className="block px-3 py-2.5"><b className="text-name font-semibold" data-keep-words>{place(h.name)}</b><span className="mt-1 flex flex-wrap gap-x-3.5 gap-y-0.5">{COLS.map((c) => <span key={c.key} className="text-xs text-slate-600"><span>{c.label}</span> <b className={cx('text-grid font-semibold tabular-nums', c.bad?.(h) ? 'text-red-700' : 'text-slate-900')} data-keep-words>{n(h[c.key] as number)}</b></span>)}</span></td></HospitalRow>)}</tbody></table>
      </Panel>
      <Part id="work" title="Late work of all hospitals" count={d.work.reduce((a, w) => a + w.n, 0)} note="Steps past the time allowed, desk by desk"><Work d={d} now={now} /></Part>
    </>
  );
}
