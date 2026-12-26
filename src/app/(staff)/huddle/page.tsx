import { behind } from '@/lib/behind';
import { MonitorPlay } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { BrandMark } from '@/components/shared/BrandMark';
import { HospitalRow } from '@/components/hq/HospitalRow';
import { ListHead } from '@/components/hq/List';
import { btn, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { dueChoices, hours, together, type DayNumbers, type HuddleData, type HuddleHospital } from '@/lib/huddle';
import { place, plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { grouped, watchAt } from '@/lib/watch';
import { AgreedRow, HuddleDecide, type Topic } from './ActionForm';

type LateDesk = { id: string | null; desk: string | null; n: number };
const n = (v: number) => v.toLocaleString('en-IN');
const dayText = (d: string, weekday: 'long' | 'short' = 'long') => new Intl.DateTimeFormat('en-IN', { timeZone: 'Asia/Kolkata', weekday, day: 'numeric', month: weekday === 'long' ? 'long' : 'short' }).format(new Date(`${d}T12:00:00+05:30`));
const minus = (d: string, k: number) => new Date(Date.parse(`${d}T12:00:00+05:30`) - k * 86_400_000).toISOString().slice(0, 10);

/**
 * The morning meeting. For the network: every hospital side by side, yesterday, now and what needs a decision. For one hospital: its
 * numbers, the topics in the order they matter, and the actions agreed, each with a name and a time. No patient is named anywhere, so it
 * may stand on the screen of the meeting room.
 */
export default async function HuddlePage({ searchParams }: { searchParams: { wall?: string; about?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cockpit.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const wall = searchParams.wall === '1'; const crm = createClient().schema('crm');
  const [got, late, people] = await Promise.all([crm.rpc('huddle', { p_centre: centre }), centre ? crm.rpc('late_by_desk', { p_centre: centre }) : null, centre && !wall ? crm.rpc('huddle_people', { p_centre: centre }) : null]);
  const d = got.data as HuddleData | null; const now = Date.now();
  if (got.error || !d || d.hospitals.length === 0) return <div><ListHead title="Daily huddle" /><div className="mt-3"><Failed /></div></div>;
  const one = d.hospitals.length === 1 ? d.hospitals[0] : null; const title = `${one ? place(one.name) : 'All hospitals'}, ${dayText(d.day)}`;
  const body = one ? <One h={one} d={d} late={(late?.data ?? []) as LateDesk[]} people={(people?.data ?? []) as { staff_id: string; full_name: string; role_names: string }[]} now={now} wall={wall} about={searchParams.about ?? null} /> : <All d={d} now={now} wall={wall} />;
  if (wall) return (
    <main className="min-h-[calc(100dvh/1.35)] bg-ground p-4" style={{ zoom: 1.35 }}>
      <AutoRefresh seconds={60} />
      <div className="flex flex-wrap items-center gap-4"><BrandMark size="lg" /><h1 className="text-xl font-semibold tracking-tight"><span>Daily huddle</span>, <span data-keep-words>{title}</span></h1><Link href="/huddle" className={cx(btn('quiet'), 'ml-auto')}>Leave the wall screen</Link></div>
      {body}
    </main>
  );
  return (
    <div>
      <ListHead title="Daily huddle" note={<span data-keep-words>{title}</span>}>
        {one ? <Link href="/cockpit/digest" className={btn('quiet')}>Patients to talk about</Link> : null}
        <Link href="/huddle?wall=1" className={cx(btn(), 'hidden md:inline-flex')}><MonitorPlay className="h-4 w-4" aria-hidden /><span>Meeting-room screen</span></Link>
      </ListHead>
      {body}
    </div>
  );
}

type Cell = { label: string; value: string; note?: React.ReactNode; tone?: 'bad' | 'warn'; href?: string };
/** A row of numbers about one stretch of time. */
function Strip({ title, note, cells, wall }: { title: string; note?: string; cells: Cell[]; wall: boolean }) {
  return (
    <Panel className="mt-3 overflow-hidden">
      <PanelHead title={title} note={note ? <span data-keep-words>{note}</span> : undefined} />
      <ul className="cells grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8">{cells.map((c) => {
        const body = <><span className="block text-xs text-slate-600">{c.label}</span><span className={cx('block text-xl font-semibold tracking-tight tabular-nums', c.tone === 'bad' ? 'text-red-700' : c.tone === 'warn' ? 'text-amber-800' : '')} data-keep-words>{c.value}</span><span className="block text-xs text-slate-500">{c.note ?? '\u00a0'}</span></>;
        return <li key={c.label} className="bg-white">{c.href && !wall ? <Link href={c.href} className="block h-full px-3 py-2.5 hover:bg-slate-50">{body}</Link> : <div className="h-full px-3 py-2.5">{body}</div>}</li>;
      })}</ul>
    </Panel>
  );
}
const Before = ({ v }: { v: string }) => <><span data-keep-words>{v}</span> <span>the day before</span></>;

/** The meeting of one hospital. */
function One({ h, d, late, people, now, wall, about }: { h: HuddleHospital; d: HuddleData; late: LateDesk[]; people: { staff_id: string; full_name: string; role_names: string }[]; now: number; wall: boolean; about: string | null }) {
  const y = h.yesterday; const b = h.before; const t = h.today; const w = h.now; const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', hour: '2-digit', hourCycle: 'h23' }).format(now)) + Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kolkata', minute: '2-digit' }).format(now)) / 60;
  const topics: Topic[] = [
    ...grouped(d.watch).map((x): Topic => ({ code: x.code, text: x.text, advice: x.advice, serious: x.serious, href: watchAt(x.code) ?? '/slipping', given: x.places[0]?.given ?? null })),
    ...(h.decide.late > 0 ? [{ code: null, text: h.decide.late === 1 ? 'One step of all desks is late' : `${n(h.decide.late)} steps of all desks are late`, advice: null, serious: h.decide.sent_up > 0, href: '/slipping', given: null, more: late.slice(0, 8).map((x) => ({ label: x.desk ?? 'Nobody named', n: x.n, href: x.id ? `/cockpit/late?desk=${x.id}` : null })) }] : []),
    ...(h.decide.long_stay > 0 ? [{ code: null, text: h.decide.long_stay === 1 ? 'One patient stays longer than planned' : `${n(h.decide.long_stay)} patients stay longer than planned`, advice: null, serious: false, href: '/cockpit/digest#long', given: null }] : []),
    ...(h.decide.complaints > 0 ? [{ code: null, text: h.decide.complaints_late === 1 ? 'One complaint is past its time' : h.decide.complaints_late > 1 ? `${n(h.decide.complaints_late)} complaints are past their time` : h.decide.complaints === 1 ? 'One complaint is open' : `${n(h.decide.complaints)} complaints are open`, advice: null, serious: h.decide.complaints_late > 0, href: behind('complaints_open', { days: {}, centre: h.id, tab: 'huddle' }), given: null }] : []),
    ...(h.decide.reviews > 0 ? [{ code: null, text: h.decide.reviews === 1 ? 'One low review has no reply' : `${n(h.decide.reviews)} low reviews have no reply`, advice: null, serious: false, href: '/marketing/reviews', given: null }] : []),
  ];
  const of = (list: string, v: number) => (v > 0 ? behind(list, { days: { from: minus(d.day, 1), to: minus(d.day, 1) }, centre: h.id, tab: 'huddle' }) : undefined);
  return (
    <>
      <Strip title="Yesterday" note={dayText(minus(d.day, 1), 'short')} wall={wall} cells={[
        { label: 'New enquiries', value: n(y.leads), note: <Before v={n(b.leads)} />, href: of('leads', y.leads) }, { label: 'OPD visits', value: n(y.opd), note: <Before v={n(b.opd)} />, href: of('opd', y.opd) }, { label: 'Did not come', value: n(y.missed), note: <Before v={n(b.missed)} />, href: of('missed', y.missed) }, { label: 'Admission advised', value: n(y.advised), note: <Before v={n(b.advised)} />, href: of('advised', y.advised) },
        { label: 'Admitted', value: n(y.admitted), note: <Before v={n(b.admitted)} />, href: of('admitted', y.admitted) }, { label: 'Operations', value: n(y.operated), note: <Before v={n(b.operated)} />, href: of('operated', y.operated) }, { label: 'Went home', value: n(y.home), note: <Before v={n(b.home)} />, href: of('home', y.home) }, { label: 'From fit to leaving', value: hours(y.fit_to_home), note: b.fit_to_home === null ? undefined : <Before v={hours(b.fit_to_home)} /> },
      ]} />
      <Strip title="Today" note={wall ? undefined : 'Tap a number to open its patients.'} wall={wall} cells={[
        { label: 'Beds free', value: `${n(w.free)} / ${n(w.beds)}`, note: w.cleaning > 0 ? <><span data-keep-words>{w.cleaning}</span> <span>being cleaned</span></> : undefined, tone: w.beds > 0 && w.free === 0 ? 'bad' : undefined, href: '/beds' }, { label: 'ICU beds free', value: `${n(w.icu_free)} / ${n(w.icu)}`, tone: w.icu > 0 && w.icu_free === 0 ? 'bad' : undefined, href: '/beds' },
        { label: 'In-patients', value: n(w.inside), note: t.admitted > 0 ? <><span data-keep-words>{t.admitted}</span> <span>came in today</span></> : undefined, href: '/inpatients' }, { label: 'Still to come in', value: n(w.coming), href: '/admissions' }, { label: 'Planned to go home', value: n(w.going), note: <><span data-keep-words>{t.home}</span> <span>have left</span></>, href: '/discharge' },
        { label: 'Fit, not left yet', value: n(w.fit), href: '/discharge' }, { label: 'Operations', value: n(w.theatre), note: <><span data-keep-words>{t.operated}</span> <span>started</span></>, href: '/ot' }, { label: 'OPD appointments', value: n(t.booked), note: <><span data-keep-words>{t.opd}</span> <span>{t.opd === 1 ? 'visit so far' : 'visits so far'}</span></>, href: '/appointments/day' },
      ]} />
      {wall ? (
        <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
          <Panel><PanelHead title="What needs a decision" /><ul className="divide-y divide-line">{topics.slice(0, 9).map((x) => <li key={x.text} className="flex items-start gap-2 px-3 py-2"><span className={cx('mt-[5px] h-2 w-2 shrink-0 rounded-full', x.serious ? 'bg-red-600' : 'bg-amber-500')} aria-hidden /><span className="min-w-0 text-head font-medium leading-snug"><span>{x.text}</span>{x.given ? <span className="block text-xs font-medium text-emerald-800"><span>In hand</span>: <span data-keep-words>{plain(x.given.who ?? '')}</span></span> : null}</span></li>)}</ul></Panel>
          <Panel><PanelHead title="Agreed" />{d.actions.length === 0 ? <p className="p-3 text-grid text-slate-600">No action is open.</p> : <ul className="divide-y divide-line">{d.actions.slice(0, 10).map((a) => <AgreedRow key={a.id} a={{ ...a, mine: false }} now={now} />)}</ul>}</Panel>
        </div>
      ) : <HuddleDecide centre={h.id} topics={topics} people={people} agreed={d.actions} times={dueChoices(hour)} now={now} start={about} />}
    </>
  );
}

const COLS: { group: string; label: string; v: (h: HuddleHospital) => string; sub?: (h: HuddleHospital) => string | null; bad?: (h: HuddleHospital) => boolean }[] = [
  ...([['leads', 'Enquiries'], ['opd', 'OPD'], ['missed', 'Missed'], ['advised', 'Advised'], ['admitted', 'Admitted'], ['operated', 'Operated'], ['home', 'Went home']] as [keyof DayNumbers, string][]).map(([k, label]) => ({ group: 'Yesterday', label, v: (h: HuddleHospital) => n(h.yesterday[k] ?? 0), sub: (h: HuddleHospital) => n(h.before[k] ?? 0) })),
  { group: 'Now', label: 'Beds free', v: (h) => n(h.now.free), sub: (h) => `of ${n(h.now.beds)}`, bad: (h) => h.now.beds > 0 && h.now.free === 0 }, { group: 'Now', label: 'ICU free', v: (h) => n(h.now.icu_free), sub: (h) => `of ${n(h.now.icu)}`, bad: (h) => h.now.icu > 0 && h.now.icu_free === 0 },
  { group: 'Now', label: 'Coming in', v: (h) => n(h.now.coming) }, { group: 'Now', label: 'Going home', v: (h) => n(h.now.going) }, { group: 'Now', label: 'Operations', v: (h) => n(h.now.theatre) },
  { group: 'To decide', label: 'Late', v: (h) => n(h.decide.late) }, { group: 'To decide', label: 'Long stays', v: (h) => n(h.decide.long_stay) }, { group: 'To decide', label: 'Actions', v: (h) => n(h.actions), sub: (h) => (h.actions_late > 0 ? `${h.actions_late} late` : null), bad: (h) => h.actions_late > 0 },
];
const GROUPS = Array.from(new Set(COLS.map((c) => c.group)));

/** Every hospital side by side. Pressing one opens its meeting. */
function All({ d, now, wall }: { d: HuddleData; now: number; wall: boolean }) {
  const sum = together(d.hospitals); const warnings = grouped(d.watch); const serious = (id: string) => d.watch.filter((w) => w.centre_id === id && w.serious).length;
  const cell = (h: HuddleHospital, c: (typeof COLS)[number]) => <><span className={cx('tabular-nums', c.bad?.(h) && 'font-semibold text-red-700')}>{c.v(h)}</span>{c.sub?.(h) ? <span className={cx('block text-tiny tabular-nums', c.bad?.(h) ? 'text-red-700' : 'text-slate-500')}>{c.sub(h)}</span> : null}</>;
  const starts = (i: number) => i > 0 && COLS[i - 1].group !== COLS[i].group;
  return (
    <>
      <Panel className="mt-3 overflow-hidden">
        <PanelHead title="Hospital by hospital" note={wall ? undefined : 'The small number under yesterday is the day before. Tap a hospital to open its meeting.'} />
        <div className="hidden overflow-x-auto md:block"><table className="w-full whitespace-nowrap text-grid">
          <thead><tr className="border-b border-line bg-slate-50 text-xs text-slate-600"><th className="px-3 py-1 text-left font-medium" rowSpan={2}>Hospital</th>{GROUPS.map((g, i) => <th key={g} colSpan={COLS.filter((c) => c.group === g).length + (g === 'To decide' ? 1 : 0)} className={cx('px-2 pt-1.5 text-left font-semibold text-slate-800', i > 0 && 'border-l border-line')}>{g}</th>)}</tr>
            <tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{COLS.map((c, i) => <th key={c.group + c.label} className={cx('px-1.5 pb-1.5 text-right font-medium xl:px-2', starts(i) && 'border-l border-line')}>{c.label}</th>)}<th className="px-2 pb-1.5 pr-3 text-right font-medium">Warnings</th></tr></thead>
          <tbody>
            {d.hospitals.map((h) => <HospitalRow key={h.id} id={h.id} off={wall}><td className="px-3 py-1.5 font-semibold" data-keep-words>{place(h.name)}</td>{COLS.map((c, i) => <td key={c.group + c.label} className={cx('h-11 px-1.5 text-right leading-tight xl:px-2', starts(i) && 'border-l border-line')}>{cell(h, c)}</td>)}<td className="px-2 pr-3 text-right"><span className={cx('tabular-nums', serious(h.id) > 0 && 'rounded bg-red-50 px-1.5 py-0.5 font-semibold text-red-700')}>{serious(h.id)}</span></td></HospitalRow>)}
            <tr className="border-t-2 border-line bg-slate-50 font-semibold"><td className="px-3 py-1.5">All hospitals</td>{COLS.map((c, i) => <td key={c.group + c.label} className={cx('h-11 px-1.5 text-right leading-tight xl:px-2', starts(i) && 'border-l border-line')}>{cell(sum, { ...c, bad: undefined })}</td>)}<td className="px-2 pr-3 text-right tabular-nums">{d.watch.filter((w) => w.serious).length}</td></tr>
          </tbody></table></div>
        <table className="block w-full text-grid md:hidden"><tbody className="block">{d.hospitals.map((h) => (
          <HospitalRow key={h.id} id={h.id}><td className="block px-3 py-2.5"><span className="flex items-baseline justify-between gap-2"><b className="text-name font-semibold" data-keep-words>{place(h.name)}</b>{serious(h.id) > 0 ? <span className="rounded bg-red-50 px-1.5 py-0.5 text-xs font-semibold text-red-700"><span data-keep-words>{serious(h.id)}</span> <span>warnings</span></span> : null}</span>
            {GROUPS.map((g) => <span key={g} className="mt-1.5 block"><span className="block text-xs font-semibold text-slate-700">{g}</span><span className="flex flex-wrap gap-x-3.5 gap-y-0.5">{COLS.filter((c) => c.group === g).map((c) => <span key={c.label} className="text-xs text-slate-600"><span>{c.label}</span> <b className={cx('text-grid font-semibold tabular-nums', c.bad?.(h) ? 'text-red-700' : 'text-slate-900')} data-keep-words>{c.v(h)}</b></span>)}</span></span>)}</td></HospitalRow>))}</tbody></table>
      </Panel>
      <div className={cx('mt-3 grid items-start gap-3', wall ? 'lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]' : 'lg:grid-cols-2')}>
        <Panel><PanelHead title="What needs a decision" note="All hospitals together, the most serious first" />
          {warnings.length === 0 ? <p className="p-3 text-grid text-slate-600">Nothing is off its limit right now.</p> : <ul className={wall ? 'cells grid grid-cols-2' : 'divide-y divide-line'}>{warnings.map((w) => { const has = w.places.filter((p) => p.given); const body = <><span className={cx('mt-[5px] h-2 w-2 shrink-0 rounded-full', w.serious ? 'bg-red-600' : 'bg-amber-500')} aria-hidden /><span className="min-w-0 flex-1"><span className="block text-grid font-semibold leading-snug">{w.text}</span><span className="block text-xs text-slate-600"><span className="font-medium text-slate-800" data-keep-words>{w.places.map((x) => [x.name, x.says].filter(Boolean).join(' ')).join(', ')}</span></span>{has.length > 0 ? <span className="block text-xs font-medium text-emerald-800"><span>In hand at</span> <span data-keep-words>{has.map((p) => `${p.name} (${plain(p.given?.who ?? '')})`).join(', ')}</span></span> : null}</span></>; return <li key={w.code} className={wall ? 'bg-white' : undefined}>{wall ? <div className="flex gap-2 px-3 py-2">{body}</div> : <Link href={watchAt(w.code) ?? '/slipping'} className="flex gap-2 px-3 py-2 hover:bg-slate-50">{body}</Link>}</li>; })}</ul>}</Panel>
        <Panel><PanelHead title="Agreed" note="Open actions of all hospitals" />{d.actions.length === 0 ? <p className="p-3 text-grid text-slate-600">No action is open. Open a hospital to agree one.</p> : <ul className="divide-y divide-line">{d.actions.slice(0, 40).map((a) => <AgreedRow key={a.id} a={wall ? { ...a, mine: false } : a} now={now} place={place(a.centre)} />)}</ul>}</Panel>
      </div>
    </>
  );
}
