import { notFound } from 'next/navigation';
import { BrainCircuit } from 'lucide-react';
import { MoveMark } from '@/components/hq/Cockpit';
import { DayChart } from '@/components/hq/DayChart';
import { Bar, Facts, type Fact } from '@/components/hq/List';
import { NumTable } from '@/components/hq/NumTable';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { SubHead } from '@/components/hq/Table';
import { btn, Chip, cx, Meter, Panel, PanelHead } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import Link from '@/components/shared/Link';
import { todayIST } from '@/lib/appointments';
import { scoreTone, type CallPerson, type CallTeam } from '@/lib/call-page';
import { clock, dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatDuration } from '@/lib/format';
import { place, plain } from '@/lib/line';
import { partOf, sumBy, type NumCol } from '@/lib/num-table';
import { addressOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const some = (n: number) => n.toLocaleString('en-IN');
/** The average of the scored calls of all these people together, not the average of their averages. */
const average = (r: CallPerson[]) => { const n = sumBy(r, (x) => x.scored); return n > 0 ? Math.round(sumBy(r, (x) => (x.average ?? 0) * x.scored) / n) : null; };

/** The call team in numbers: who spoke with how many, what came of it, how good the calls are, and which one to listen to next. */
export default async function CallTeamPage({ searchParams: s }: { searchParams: { days?: string; from?: string; to?: string; sort?: string; up?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('lead.view') && !permissions.has('call.view_all')) notFound();
  const today = todayIST(); const period = readPeriod(s, today, '7'); const parts = periodParts(period); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const { data, error } = await createClient().schema('crm').rpc('call_team', { p_from: period.from, p_to: period.to, p_centre: centre }); const d = data as CallTeam | null;
  const title = !d || d.all ? 'Call team' : 'My calls in numbers'; const head = <SubHead back="Calls" backTo="/calls" title={title} note={d && !d.all ? 'Your own calls. The head of the call centre sees the whole team.' : 'Who spoke with how many, and how good the calls are'} />;
  if (error || !d) return <>{head}<Failed /></>;
  const p = d.people; const calls = sumBy(p, (x) => x.calls); const spoke = sumBy(p, (x) => x.spoke); const scored = sumBy(p, (x) => x.scored); const critical = sumBy(p, (x) => x.critical); const score = average(p); const before = sumBy(p, (x) => x.spoke_before);
  const facts: Fact[] = [
    { label: 'Spoke with', value: <span className="flex items-baseline gap-2"><span data-keep-words>{some(spoke)}</span><MoveMark m={{ kind: 'n', up: true }} now={spoke} before={before} /></span>, note: <><span>before:</span> <span data-keep-words>{some(before)}</span></> },
    { label: 'Reached', value: <span data-keep-words>{partOf(spoke, calls) ?? '–'}{calls > 0 ? '%' : ''}</span>, note: <><span>of</span> <span data-keep-words>{some(calls)}</span> <span>calls</span></> },
    { label: 'Usual length', value: <span data-keep-words>{spoke > 0 ? formatDuration(Math.round(sumBy(p, (x) => x.seconds) / spoke)) : '–'}</span>, note: 'when somebody answered' },
    { label: 'Appointments booked', value: <span data-keep-words>{some(sumBy(p, (x) => x.booked))}</span>, note: d.all ? 'by the same people' : 'by you' },
    { label: 'Score', value: <span data-keep-words>{score ?? '–'}</span>, note: <><span data-keep-words>{some(scored)}</span> <span>calls scored</span></>, tone: score !== null && scoreTone(score) === 'bad' ? 'bad' : undefined },
    { label: 'Critical mistakes', value: <span data-keep-words>{some(critical)}</span>, note: 'wrong information, rudeness, emergency', tone: critical > 0 ? 'bad' : undefined }];
  const cols: NumCol<CallPerson>[] = [
    { key: 'name', label: 'Name', v: (r) => plain(r.name ?? 'Unknown'), sub: (r) => (centre || !r.places ? '' : r.places.split(', ').length > 1 ? `${r.places.split(', ').length} hospitals` : place(r.places)) },
    { key: 'spoke', label: 'Spoke with', v: (r) => r.spoke, bar: true },
    { key: 'reach', label: 'Reached', kind: 'percent', v: (r) => partOf(r.spoke, r.calls), total: () => partOf(spoke, calls) },
    { key: 'came', label: 'Came in', v: (r) => r.came || null, help: 'Calls from patients that this person answered', desk: true },
    { key: 'booked', label: 'Booked', v: (r) => r.booked || null },
    { key: 'scored', label: 'Scored', v: (r) => r.scored || null, desk: true },
    { key: 'score', label: 'Score', v: (r) => r.average, bad: (r) => r.average !== null && scoreTone(r.average) === 'bad', total: () => score },
    { key: 'critical', label: 'Critical', v: (r) => r.critical || null, bad: (r) => r.critical > 0 },
    { key: 'weak', label: 'Loses most points on', kind: 'text', v: (r) => r.weak, desk: true }];
  const by = (k: string, u: boolean) => addressOf('/calls/agents', { ...parts, sort: k, up: u && '1' }); const first = d.days[0]?.[0]; const last = d.days[d.days.length - 1]?.[0];
  return (
    <>
      {head}
      <Bar><PeriodBar path="/calls/agents" period={period} today={today} keep={{ sort: s.sort ?? null, up: s.up ?? null }} /></Bar>
      <Facts items={facts} />
      <div className="grid grid-cols-1 items-start gap-x-3 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0">
          {d.all ? <NumTable title="The team" cols={cols} rows={p} keyOf={(r) => r.id} sort={cols.some((c) => c.key === s.sort) ? s.sort! : 'spoke'} up={s.up === '1'} by={by} none="Nobody was on the phone in these days." total="All" /> : null}
          {d.days.length > 1 && spoke > 0 ? <Panel className="mt-3"><PanelHead title="Day by day" note="Calls in which somebody answered" /><div className="px-3 pb-2 pt-3"><DayChart points={d.days.map(([day, n]) => [day, Number(n)])} label="Calls in which somebody answered" h={92} /><p className="mt-1 flex justify-between text-xs text-slate-500" data-keep-words><span>{first ? dayMonth(first) : ''}</span><span>{last ? dayMonth(last) : ''}</span></p></div></Panel> : null}
        </div>
        <div className="min-w-0">
          {d.next ? (
            <section className="mt-3 rounded-lg border border-ai-200 bg-ai-50 p-3 text-grid"><h2 className="flex items-center gap-1.5 text-head font-semibold text-ai-800"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span>Listen to this one next</span></h2>
              <p className="mt-1"><b className="font-semibold" data-keep-words>{plain(d.next.staff)}</b>: <span data-keep-words>{d.next.heard}</span> <span>of</span> <span data-keep-words>{d.next.calls}</span> <span>calls scored in 30 days</span></p><p className="text-xs text-slate-600"><span data-keep-words>{dayMonth(d.next.at)}, {clock(d.next.at)}{d.next.seconds ? `, ${formatDuration(d.next.seconds)}` : ''}</span>{d.next.recording ? null : <>, <span>no recording</span></>}</p>
              <Link href={`/calls/${d.next.id}`} className={cx(btn(), 'mt-2')}>Open this call</Link></section>) : null}
          {d.lines.length > 0 ? (
            <Panel className="mt-3"><PanelHead title="Where points are lost" note="share of the points reached" /><ul className="space-y-2.5 p-3">{d.lines.map((l) => <li key={l.label} className="text-grid"><span className="flex items-baseline justify-between gap-3"><span className="min-w-0">{l.label}</span><b className={cx('shrink-0 font-semibold tabular-nums', scoreTone(l.pct) === 'bad' && 'text-red-700')} data-keep-words>{l.pct}%</b></span><Meter v={l.pct} tone={scoreTone(l.pct)} className="mt-1" /></li>)}</ul></Panel>) : null}
          {d.lowest.length > 0 ? (
            <Panel className="mt-3"><PanelHead title="Lowest scores" note={d.all ? 'to talk about' : 'to learn from'} /><ul className="divide-y divide-line">{d.lowest.map((c) => <li key={c.id}><Link href={`/calls/${c.id}`} className="flex min-h-11 items-center gap-3 px-3 py-1.5 text-grid hover:bg-slate-50"><span className="w-8 shrink-0 text-right text-head font-semibold tabular-nums text-red-700" data-keep-words>{c.total}</span><span className="min-w-0 flex-1"><span className="block truncate font-medium" data-keep-words>{d.all ? plain(c.staff ?? '') : c.patient ? plain(c.patient) : 'Number not on record'}</span><span className="block truncate text-xs text-slate-600" data-keep-words>{[d.all && c.patient ? plain(c.patient) : null, `${dayMonth(c.at)}, ${clock(c.at)}`].filter(Boolean).join(', ')}</span></span>{c.critical ? <Chip tone="bad">Critical</Chip> : null}</Link></li>)}</ul></Panel>) : null}
          {scored === 0 && spoke > 0 ? <p className="mt-3 rounded-lg border border-line bg-white p-3 text-grid text-slate-600">No call of these days was scored yet.</p> : null}
        </div>
      </div>
    </>
  );
}
