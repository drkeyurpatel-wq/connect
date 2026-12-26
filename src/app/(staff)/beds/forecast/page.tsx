import { notFound } from 'next/navigation';
import { BedWeek, fullness, shareOf, allOf, type BedPlace } from '@/components/hq/BedWeek';
import { Bar, Pager } from '@/components/hq/List';
import { dayName } from '@/lib/due';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { getFilters } from '@/lib/filters';
import { place, plain, sexAge } from '@/lib/line';
import { addressOf, pageOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { DayForm } from './DayForm';

type Row = { id: string; kind: 'case' | 'stay'; pid: string; name: string; h1: string; age?: number; sex?: string; what?: string; doctor?: string; place: string; on?: string; nth?: number; spot?: string; stage?: string; risk?: number; usual?: string };
type Data = { today: string; way: 'in' | 'out' | 'past' | 'none'; day: string; at: string | null; own: boolean; found: number; page: number; size: number; full: number; none: number; past: number; hospitals: BedPlace[]; rows: Row[] };
const DAY = /^\d{4}-\d{2}-\d{2}$/; const ID = /^[0-9a-f]{8}-[0-9a-f-]{27}$/i;
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Whether there are enough beds in the next seven days: each hospital day by day, who comes, who goes home, and whose day is still missing. */
export default async function BedForecast({ searchParams: s }: { searchParams: { way?: string; day?: string; at?: string; page?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const way = ['in', 'out', 'past'].includes(s.way ?? '') ? s.way! : 'none'; const day = DAY.test(s.day ?? '') ? s.day! : null; const at = ID.test(s.at ?? '') ? s.at! : null; const page = pageOf(s.page);
  const { data, error } = await createClient().schema('crm').rpc('bed_week', { p: { centre, way, day, at, page } }); const d = data as Data | null;
  const head = (note: React.ReactNode) => <SubHead back="Beds" backTo="/beds" title="Beds in the next 7 days" note={note} />;
  if (error || !d) return <>{head(null)}<div className="mt-3"><Failed /></div></>;
  const to = (p: { way: string; day?: string | null; at?: string | null; page?: number | null }) => addressOf('/beds/forecast', { way: p.way === 'none' ? null : p.way, day: p.day ?? null, at: p.at ?? null, page: p.page ?? null });
  const said = (day: string) => (day === d.today ? 'today' : day === plus(d.today, 1) ? 'tomorrow' : dayName(day));
  const short = d.hospitals.flatMap((h) => h.days.filter((x) => fullness(x, d.full) === 'bad').map((x) => ({ h, x }))); const all = allOf(d.hospitals); const peak = all.days.reduce((a, x) => (shareOf(x) > shareOf(a) ? x : a), all.days[0]);
  const one = d.hospitals.length === 1; const several = !one && !d.at; const can = permissions.has('stay.plan') || permissions.has('discharge.mark'); const set = can && (d.way === 'none' || d.way === 'past'); const days = Array.from({ length: 21 }, (_, i) => plus(d.today, i)); const where = d.at && !one ? `, ${place(d.hospitals.find((h) => h.id === d.at)?.name ?? '')}` : '';
  const cols: TCol<Row>[] = [
    { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={plain(r.name)} h1={r.h1} age={sexAge(r.age ?? null, r.sex ?? null)} /> },
    { key: 'w', label: d.way === 'in' ? 'Comes for' : 'Here for', cell: (r) => <span className="line-clamp-2" data-keep-words title={r.what}>{r.what ?? '–'}</span> },
    { key: 'd', label: 'Doctor', cell: (r) => <span data-keep-words>{plain(r.doctor ?? '') || '–'}</span> },
    ...(several ? [{ key: 'h', label: 'Hospital', cell: (r: Row) => <span data-keep-words>{place(r.place)}</span> }] : []),
    { key: 's', label: d.way === 'in' ? 'Room asked for' : 'Bed', cell: (r) => (r.spot ? <span data-keep-words={d.way !== 'in' || undefined}>{r.spot}</span> : null) },
    ...(d.way === 'in' ? [{ key: 'r', label: 'Papers', cell: (r: Row) => (r.stage === 'ready' ? <Chip tone="good">All papers ready</Chip> : <Chip tone="warn">Papers still open</Chip>) }]
      : [{ key: 'n', label: 'In hospital', right: true, cell: (r: Row) => (r.nth ? <><span>day</span> <span data-keep-words>{r.nth}</span></> : null) },
        ...(d.way === 'out' && d.day !== d.today ? [] : [{ key: 'o', label: d.way === 'none' ? 'Usual for this' : 'Day for going home', cell: (r: Row) => { const v = d.way === 'none' ? r.usual : r.on; return v ? <span className={d.way === 'past' ? 'font-medium text-red-700' : undefined}>{dayName(v)}</span> : null; } }])]),
    ...(set ? [{ key: 'x', label: d.way === 'past' ? 'New day' : 'Goes home', act: true, right: true, cell: (r: Row) => <DayForm key={`${r.id}${r.on ?? ''}`} stay={r.id} name={plain(r.name)} days={days} first={r.usual ?? plus(d.today, 1)} /> }] : []),
  ];
  const title = d.way === 'in' ? 'Coming in' : d.way === 'out' ? 'Going home' : d.way === 'past' ? 'The day for going home has passed' : 'No day for going home yet';
  return (
    <>
      {head(short.length > 0 ? <span className="font-medium text-red-700"><span>Short of beds</span>: <span>{short.slice(0, 3).map(({ h, x }, i) => <span key={h.id + x.day}>{i ? ', ' : ''}{one ? null : <><span data-keep-words>{place(h.name)}</span> </>}<span>{said(x.day)}</span></span>)}</span>{short.length > 3 ? <> <span>and</span> <span data-keep-words>{short.length - 3}</span> <span>more</span></> : null}</span>
        : peak ? <><span>Enough beds. The fullest day is</span> <span>{said(peak.day)}</span>, <span data-keep-words>{shareOf(peak)}%</span></> : null)}
      <BedWeek places={d.hospitals} full={d.full} pick={{ way: d.way, day: d.day, at: d.at }} to={to} own={false} />
      <p className="mt-2 max-w-[130ch] text-xs text-slate-600"><b className="font-semibold text-slate-800">+ comes in, − goes home:</b> tap a number to see the patients. The share is how many beds are taken at the end of the day: patients in bed who stay, admissions booked, and the patients who usually come on top, emergencies too (last four weeks). A patient without a day for going home is counted for two more days.{d.own ? ' The lists show only your own patients.' : ''}</p>
      <div id="who"><Bar>
        <Seg label="Patients behind the numbers" current={d.way} items={[{ key: 'none', label: 'No day yet', href: to({ way: 'none' }), n: d.none }, { key: 'past', label: 'Day has passed', href: to({ way: 'past' }), n: d.past, late: true }, { key: 'in', label: 'Coming in', href: to({ way: 'in', day: d.day, at: d.at }) }, { key: 'out', label: 'Going home', href: to({ way: 'out', day: d.day, at: d.at }) }]} />
        <h2 className="text-head font-semibold">{title}{d.way === 'in' || d.way === 'out' ? <>, <span>{dayName(d.day)}</span></> : null}<span data-keep-words>{where}</span> <span className="font-normal text-slate-600" data-keep-words>{d.found}</span></h2>
      </Bar></div>
      <Table rows={d.rows} cols={cols} href={(r) => (r.kind === 'case' ? `/cases/${r.id}` : `/inpatients/${r.id}`)} none={d.way === 'none' ? 'Every patient in bed has a day for going home.' : d.way === 'past' ? 'No day has passed.' : d.way === 'in' ? 'Nobody is booked for this day.' : 'Nobody is to go home on this day.'} />
      <Pager page={d.page} size={d.size} total={d.found} to={(p) => to({ way: d.way, day: d.way === 'in' || d.way === 'out' ? d.day : null, at: d.at, page: p > 1 ? p : null })} />
    </>
  );
}
