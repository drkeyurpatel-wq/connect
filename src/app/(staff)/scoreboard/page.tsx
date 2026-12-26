import { notFound } from 'next/navigation';
import { MoveMark } from '@/components/hq/Cockpit';
import { DayChart } from '@/components/hq/DayChart';
import { Bar, Facts, ListHead, type Fact } from '@/components/hq/List';
import { NumTable, Reasons } from '@/components/hq/NumTable';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { PickGo } from '@/components/hq/PickGo';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { dayMonth } from '@/lib/due';
import { eventLabel } from '@/lib/event-labels';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { sumBy, type NumCol } from '@/lib/num-table';
import { addressOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { atDesk, desksOf, deskText, inTime, stopsOf, type Score, type ScoreData, type ScoreKind } from '@/lib/scoreboard';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const some = (n: number) => n.toLocaleString('en-IN');
const together = (r: { timed: number; in_time: number }[]) => inTime({ timed: sumBy(r, (x) => x.timed), in_time: sumBy(r, (x) => x.in_time) });

/** What people finished: a manager compares the team and opens one person; everybody else sees their own work. No patient is named here. */
export default async function ScoreboardPage({ searchParams: s }: { searchParams: { days?: string; from?: string; to?: string; who?: string; desk?: string; sort?: string; up?: string; all?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const today = todayIST(); const period = readPeriod(s, today, '7'); const parts = periodParts(period); const centre = role?.centre_id ?? getFilters().centre ?? null; const who = ID.test(s.who ?? '') ? s.who! : null;
  const { data, error } = await createClient().schema('crm').rpc('scoreboard', { p: { from: period.from, to: period.to, centre, who } });
  if (error) return <><ListHead title="Scoreboard" /><Failed /></>;
  const d = data as ScoreData | null; if (!d) notFound();
  const facts = (r: Score[], late?: string): Fact[] => [
    { label: 'Work finished', value: <span className="flex items-baseline gap-2"><span data-keep-words>{some(sumBy(r, (x) => x.n))}</span><MoveMark m={{ kind: 'n', up: true }} now={sumBy(r, (x) => x.n)} before={sumBy(r, (x) => x.before)} /></span>, note: <><span>before:</span> <span data-keep-words>{some(sumBy(r, (x) => x.before))}</span></> },
    { label: 'In time', value: <span data-keep-words>{together(r) === null ? '–' : `${together(r)}%`}</span>, note: 'of the work with a target time' },
    { label: 'Late now', value: <span data-keep-words>{some(sumBy(r, (x) => x.late))}</span>, note: 'open and past the target time', tone: sumBy(r, (x) => x.late) > 0 ? 'bad' : undefined, href: late },
    { label: 'Open now', value: <span data-keep-words>{some(sumBy(r, (x) => x.open))}</span>, note: 'given to a person by name' }];
  const bar = <PeriodBar path="/scoreboard" period={period} today={today} keep={{ who, desk: s.desk ?? null }} />;

  if (d.days) {
    const p = d.people[0]; if (!p) notFound(); const mine = p.id === profile.staff_id; const kinds = d.kinds ?? [];
    const cols: NumCol<ScoreKind>[] = [{ key: 'name', label: 'Kind of work', v: (k) => k.name }, { key: 'n', label: 'Finished', v: (k) => Number(k.n), bar: true }, { key: 'pct', label: 'In time', kind: 'percent', v: (k) => inTime(k), total: (r) => together(r) }];
    const did = new Map<string, number>(); for (const e of d.did ?? []) did.set(eventLabel(e.name), (did.get(eventLabel(e.name)) ?? 0) + Number(e.n));
    const by = (k: string, u: boolean) => addressOf('/scoreboard', { ...parts, who, sort: k, up: u && '1' }); const first = d.days[0]?.[0]; const last = d.days[d.days.length - 1]?.[0];
    return (
      <>
        {d.lead ? <SubHead back="Scoreboard" backTo={addressOf('/scoreboard', parts)} title={plain(p.name)} note={<span>{[deskText(p), p.place ? place(p.place) : ''].filter(Boolean).join(', ')}</span>} /> : <ListHead title="My work in numbers" note="Your own work. Your manager sees the whole team." />}
        <Bar>{bar}</Bar>
        <Facts items={facts([p], mine ? '/work' : permissions.has('line.view') ? `/slipping?staff=${p.id}` : undefined)} />
        {p.n === 0 ? <Panel className="mt-3 px-4 py-8 text-center text-grid text-slate-600">No work was finished in these days.</Panel> : (
          <div className="grid items-start gap-x-3 lg:grid-cols-2">
            <div className="min-w-0">
              {d.days.length > 1 ? <Panel className="mt-3"><PanelHead title="Day by day" note="Finished work" /><div className="px-3 pb-2 pt-3"><DayChart points={d.days.map(([day, n]) => [day, Number(n)])} label="Finished work" h={92} /><p className="mt-1 flex justify-between text-xs text-slate-500" data-keep-words><span>{first ? dayMonth(first) : ''}</span><span>{last ? dayMonth(last) : ''}</span></p></div></Panel> : null}
              <Reasons title="Also written down" note="Steps saved on the screens" rows={Array.from(did, ([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n).slice(0, 12)} />
            </div>
            <div className="min-w-0"><NumTable title="By kind of work" cols={cols} rows={kinds} keyOf={(k) => k.code} sort={cols.some((c) => c.key === s.sort) ? s.sort! : 'n'} up={s.up === '1'} by={by} none="No work was finished in these days." total="All" names={false} /></div>
          </div>
        )}
      </>
    );
  }

  const desks = desksOf(d.people); const desk = desks.some((x) => x.value === s.desk) ? s.desk! : ''; const rows = atDesk(d.people, desk);
  // People are compared with others at the same desk: a first call has minutes, a grievance has days.
  const usual = new Map(desks.map((x) => [x.value, together(d.people.filter((r) => r.desk === x.value))]));
  const here = (extra: Record<string, string | null | false> = {}) => addressOf('/scoreboard', { ...parts, desk, ...extra }); const by = (k: string, u: boolean) => here({ sort: k, up: u && '1', all: s.all ?? null });
  const cols: NumCol<Score>[] = [
    { key: 'name', label: 'Name', v: (r) => plain(r.name), sub: (r) => [deskText(r), centre || !r.place ? '' : r.place.split(', ').length > 1 ? `${r.place.split(', ').length} hospitals` : place(r.place)].filter(Boolean).join(', '), href: (r) => addressOf('/scoreboard', { ...parts, who: r.id }) },
    { key: 'n', label: 'Finished', v: (r) => Number(r.n), bar: true, sub: (r) => (r.before ? `before ${some(Number(r.before))}` : null) },
    { key: 'pct', label: 'In time', kind: 'percent', v: (r) => inTime(r), help: 'Share of the work finished before its target time. Red: far below others at the same desk.', bad: (r) => { const u = usual.get(r.desk ?? '') ?? null; const v = inTime(r); return u !== null && v !== null && v <= u - 15 && r.timed >= 10; }, total: (r) => together(r) },
    { key: 'late', label: 'Late now', v: (r) => Number(r.late), bad: (r) => r.late > 0, href: (r) => (permissions.has('line.view') ? `/slipping?staff=${r.id}` : null) },
    { key: 'open', label: 'Open', v: (r) => Number(r.open), desk: true },
    ...stopsOf(rows).map((x): NumCol<Score> => ({ key: `at_${x.key}`, label: x.label, group: 'Finished, by place on the patient line', v: (r) => Number(r.stops[x.key] ?? 0) || null, total: (l) => sumBy(l, (r) => r.stops[x.key] ?? 0), desk: true }))];
  return (
    <>
      <ListHead title="Scoreboard" note="What each person finished, and how much of it in time. Press a name for one person." />
      <Bar>{bar}<PickGo label="Desk" name="desk" value={desk} options={desks} path="/scoreboard" keep={{ ...parts }} all="Every desk" /></Bar>
      <Facts items={[...facts(rows), { label: 'People', value: <span data-keep-words>{some(rows.filter((r) => r.n > 0).length)}</span>, note: 'finished something' }]} />
      <NumTable title="The team" cols={cols} rows={rows} keyOf={(r) => r.id} sort={cols.some((c) => c.key === s.sort) ? s.sort! : 'n'} up={s.up === '1'} by={by} none="No work was finished in these days." most={s.all === '1' ? undefined : 40} all={here({ sort: s.sort ?? null, up: s.up === '1' && '1', all: '1' })} total="All" />
    </>
  );
}
