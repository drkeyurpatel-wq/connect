import Link from '@/components/shared/Link';
import { dayName } from '@/lib/due';
import { place } from '@/lib/line';
import { partOf, type NumCol } from '@/lib/num-table';
import { AHEAD, offWords, type AheadArea, type AheadHospital, type AheadKind, type Outlook } from '@/lib/outlook';
import { AheadChart } from './AheadChart';
import { NumTable } from './NumTable';
import { cx, Panel } from './ui';

const n = (v: number | null | undefined) => (v === null || v === undefined ? '–' : v.toLocaleString('en-IN'));
const MARK = 'inline-block h-2.5 w-2.5 shrink-0';

/** The next two weeks: what these weekdays usually bring beside what is booked, hospital by hospital, and where the appointment times run short. */
export function Ahead({ d, many, sort, up, by }: { d: Outlook; many: boolean; sort?: string; up: boolean; by: (key: string, up: boolean) => string }) {
  const known = AHEAD.some((k) => d.week[k.key].next !== null); const off = offWords(d.off); const weeks = d.weeks ?? 0;
  const week = (key: AheadKind, group: string, booked: string): NumCol<AheadHospital>[] => [
    { key: `${key}_last`, label: 'Last 7 days', group, v: (h) => h[key].last }, { key: `${key}_next`, label: 'Next 7 days', group, bar: true, v: (h) => h[key].next, total: () => d.week[key].next }, { key: `${key}_booked`, label: booked, group, v: (h) => h[key].booked }];
  const cols: NumCol<AheadHospital>[] = [{ key: 'name', label: 'Hospital', v: (h) => place(h.name) }, ...week('opd', 'OPD visits', 'Booked'), { key: 'places', label: 'Times', group: 'OPD visits', help: 'Appointment times the doctors have in the next 7 days', v: (h) => h.places, desk: true }, ...week('admitted', 'Admissions', 'Planned'), ...week('operated', 'Operations', 'Booked')];
  const full = (a: AheadArea) => partOf(a.week, a.places); const areas: NumCol<AheadArea>[] = [{ key: 'area', label: 'Speciality', v: (a) => a.name }, { key: 'week', label: 'Visits in a usual week', bar: true, v: (a) => a.week }, { key: 'booked', label: 'Booked, next 7 days', v: (a) => a.booked }, { key: 'times', label: 'Appointment times, next 7 days', v: (a) => a.places }, { key: 'full', label: 'How full', kind: 'percent', help: 'A usual week against the appointment times', v: full, sub: (a) => (a.places === 0 ? 'no times set up' : null), bad: (a) => (full(a) ?? 0) >= 90 }];
  const pick = (list: { key: string }[], usual: string) => (list.some((c) => c.key === sort) ? (sort as string) : usual);
  return (
    <>
      <div className="mt-3 grid grid-cols-1 gap-3 lg:grid-cols-3">{AHEAD.map((k) => { const w = d.week[k.key]; return (
        <Panel key={k.key}>
          <div className="px-3 pt-2.5"><h2 className="text-xs text-slate-600"><span>{k.label}</span>, <span>next 7 days</span></h2>
            <p className="flex flex-wrap items-baseline gap-x-2"><b className="text-xl font-semibold tracking-tight tabular-nums" data-keep-words>{w.next === null ? '–' : `about ${n(w.next)}`}</b><span className="text-xs text-slate-600"><span data-keep-words>{n(w.last)}</span> <span>in the last 7 days</span></span></p></div>
          <AheadChart label={k.label} days={d.days.map((x) => ({ on: x.on, ...x[k.key] }))} />
        </Panel>); })}</div>
      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
        <span className="inline-flex items-center gap-1.5"><span className={cx(MARK, 'bg-teal-700')} aria-hidden />Booked already</span><span className="inline-flex items-center gap-1.5"><span className={cx(MARK, 'border-t-2 border-teal-700 bg-teal-100')} aria-hidden />What this weekday usually brings</span><span className="inline-flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-slate-500" aria-hidden />Lowest to highest of the last four weeks</span>
      </div>
      <Panel className="mt-3 overflow-hidden">
        <p className="px-3 py-2.5 text-grid text-slate-700">{!known ? <span>{weeks < 2 ? 'There are not two weeks of patients on record yet, so nothing can be expected. What is booked is shown.' : 'Nothing was seen in the last weeks. What is booked is shown.'}</span> : <><span>Worked out from the same weekday of the last four weeks. Holidays and festivals are not known here.</span>{off ? <span className="block text-slate-600">How far off it was in the last two weeks: {off}.</span> : null}</>}</p>
        <details className="border-t border-line"><summary className="cursor-pointer px-3 py-2 text-xs font-medium text-teal-800">The days as a table</summary>
          <div className="overflow-x-auto border-t border-line"><table className="w-full min-w-[560px] whitespace-nowrap text-grid tabular-nums"><thead><tr className="bg-slate-50 text-xs text-slate-600"><th rowSpan={2} scope="col" className="px-3 text-left font-medium">Day</th>{AHEAD.map((k) => <th key={k.key} colSpan={3} scope="colgroup" className="border-l border-line px-2 pt-1.5 text-left font-semibold text-slate-800">{k.label}</th>)}</tr>
            <tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{AHEAD.map((k) => ['Expected', 'Range', 'Booked'].map((x, i) => <th key={`${k.key}${x}`} scope="col" className={cx('px-2 pb-1.5 text-right font-medium', i === 0 && 'border-l border-line')}>{x}</th>))}</tr></thead>
            <tbody>{d.days.map((x, i) => <tr key={x.on} className="border-b border-line last:border-0"><th scope="row" className="px-3 py-1 text-left font-medium" data-keep-words>{dayName(x.on)}</th>{AHEAD.map((k) => { const v = x[k.key]; const to = v.booked > 0 ? k.day(x.on, i) : null; return [<td key={`${k.key}m`} className="border-l border-line px-2 text-right font-semibold">{n(v.mid)}</td>, <td key={`${k.key}r`} className="px-2 text-right text-slate-600">{v.low === null || v.high === null ? '–' : `${n(v.low)}–${n(v.high)}`}</td>, <td key={`${k.key}b`} className="px-2 text-right">{to ? <Link href={to} className="text-teal-800 underline decoration-teal-300 underline-offset-2">{n(v.booked)}</Link> : n(v.booked)}</td>]; })}</tr>)}</tbody></table></div></details>
      </Panel>
      {many ? <NumTable title="Hospital by hospital" cols={cols} rows={d.hospitals} keyOf={(h) => h.id} sort={pick(cols, 'opd_next')} up={up} by={by} total="All hospitals" none="No hospital to show." /> : null}
      <NumTable title="Where the OPD fills up" note="Visits of a usual week, walk-ins too, against the appointment times the doctors have open" cols={areas} rows={d.areas} keyOf={(a) => a.id} sort={pick(areas, 'full')} up={up} by={by} total="All specialities" names={false} none="No OPD visits in the last four weeks and nothing booked." />
    </>
  );
}
