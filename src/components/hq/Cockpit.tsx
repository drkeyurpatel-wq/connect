import { ArrowDown, ArrowDownRight, ArrowUp, ArrowUpRight, Sparkles } from 'lucide-react';
import Link from '@/components/shared/Link';
import { doctorCols, METRICS, metricOf, missed, move, show, whatChanged, type Changed, type CockpitData, type GridRow, type Metric, type Place } from '@/lib/cockpit';
import { dayMonth } from '@/lib/due';
import { behind } from '@/lib/behind';
import { place, plain } from '@/lib/line';
import type { NumCol } from '@/lib/num-table';
import { DayChart } from './DayChart';
import { HospitalRow } from './HospitalRow';
import { NumTable } from './NumTable';
import { cx, Panel, PanelHead } from './ui';

const INK = { good: 'text-emerald-700', bad: 'text-red-700', none: 'text-slate-500' };
/** The change against the days before: an arrow and how much. Grey while it may be chance. */
export function MoveMark({ m, now, before }: { m: Pick<Metric, 'kind' | 'up'>; now: number | null; before: number | null }) {
  const v = move(m, now, before); if (!v || v.dir === 0) return <span className="block text-tiny" aria-hidden>{'\u00a0'}</span>;
  const Icon = v.dir > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cx('inline-flex items-center text-tiny tabular-nums', INK[v.tone], v.tone !== 'none' && 'font-semibold')} title={`${show(m.kind as Metric['kind'], before)} before`}><Icon className="h-3 w-3" aria-hidden /><span className="sr-only">{v.dir > 0 ? 'up' : 'down'}</span>{v.text}</span>;
}

/** Where the numbers are read: the days in the address, and the doctor, the hospital or the report they belong to. */
type At = { days: Record<string, string>; doctor?: string | null; centre?: string | null; tab?: string | null };
/** The patients behind a number, or the screen it belongs to. */
const hrefOf = (m: Metric, at: At): string | null => (m.list ? behind(m.list, at) : m.href ?? null);
const To = ({ href, className, children }: { href: string | null; className?: string; children: React.ReactNode }) => (href ? <Link href={href} className={className} data-keep-words>{children}</Link> : <span data-keep-words>{children}</span>);

/** What changed more than chance, worked out from the numbers below: one line for each measure. Nothing is shown when nothing did. `one`: a single hospital or doctor. */
export function Changes({ d, one = false, ...at }: { d: CockpitData; one?: boolean } & At) {
  const many = !one && d.hospitals.length > 1; const list = whatChanged(many ? d.hospitals : [d.all]); if (list.length === 0) return null;
  const line = (c: Changed) => { const up = c.places[0].now > c.places[0].before; const Icon = up ? ArrowUp : ArrowDown; const ink = c.good ? 'text-emerald-800' : 'text-red-700'; return (
    <li key={c.key} className="flex items-baseline gap-2 px-3 py-1 text-grid leading-snug"><Icon className={cx('h-3 w-3 shrink-0 self-center', ink)} aria-label={up ? 'up' : 'down'} />
      <span className="min-w-0"><span>{c.metric.label}</span>{c.places.map((p, i) => <span key={p.id ?? 'all'}>{i > 0 ? ', ' : many ? ': ' : ' '}<To href={hrefOf(c.metric, { ...at, centre: p.id ?? at.centre })} className="hover:underline">{many ? <>{place(p.name)} </> : null}<b className={cx('font-semibold tabular-nums', ink)}>{show(c.metric.kind, p.now)}</b></To> <span className="text-xs tabular-nums text-slate-600" data-keep-words>({show(c.metric.kind, p.before)} <span data-words>before</span>)</span></span>)}</span></li>); };
  return (
    <Panel className="mt-3 border-ai-200 bg-ai-50">
      <PanelHead title="What changed" tone="ai" icon={Sparkles} note="Worked out from our own numbers: only changes larger than chance" />
      <div className="grid gap-x-6 py-1.5 lg:grid-cols-2">{([['Needs a look', list.filter((c) => !c.good)], ['Going well', list.filter((c) => c.good)]] as [string, Changed[]][]).map(([name, l]) => (l.length > 0 ? <div key={name}><p className="px-3 text-xs font-semibold text-ai-800">{name}</p><ul>{l.map(line)}</ul></div> : null))}</div>
    </Panel>
  );
}

const SERIES: [key: string, at: 1 | 2 | 3 | 4 | 5 | 6, color: string][] = [['leads', 1, '#257de0'], ['opd', 2, '#0f766e'], ['advised', 3, '#6a4ce2'], ['admitted', 4, '#0f766e'], ['operated', 5, '#257de0'], ['home', 6, '#0f766e']];
/** The way of a patient in six numbers, each with its days. */
export function Trends({ d, only, ...link }: { d: CockpitData; only?: string[] } & At) {
  const list = SERIES.filter(([k]) => !only || only.includes(k));
  return (
    <Panel className="mt-3 overflow-hidden">
      <ul className={cx('cells grid grid-cols-2', list.length > 2 && 'md:grid-cols-3', list.length === 6 ? 'xl:grid-cols-6' : list.length === 5 ? 'xl:grid-cols-5' : '')}>{list.map(([k, at, color]) => { const m = metricOf(k); const now = d.all.now[k] ?? 0; const before = d.all.before[k] ?? 0; return (
        <li key={k} className="bg-white px-3 pb-2 pt-2.5"><p className="text-xs text-slate-600">{m.label}</p><p className="flex items-baseline gap-2"><To href={now ? hrefOf(m, link) : null} className="hover:underline"><b className="text-xl font-semibold tracking-tight tabular-nums">{show('n', now)}</b></To><MoveMark m={m} now={now} before={before} /></p>
          <div className="mt-1.5"><DayChart label={m.label} color={color} points={d.days.map((x) => [x[0], x[at]] as [string, number])} /></div></li>); })}</ul>
      <details className="border-t border-line"><summary className="cursor-pointer px-3 py-2 text-xs font-medium text-teal-800">The days as a table</summary>
        <div className="max-h-80 overflow-auto border-t border-line"><table className="w-full text-grid tabular-nums"><thead><tr className="sticky top-0 bg-slate-50 text-xs text-slate-600"><th className="px-3 py-1.5 text-left font-medium">Day</th>{list.map(([k]) => <th key={k} className="px-3 py-1.5 text-right font-medium">{metricOf(k).short}</th>)}</tr></thead>
          <tbody>{[...d.days].reverse().map((x) => <tr key={x[0]} className="border-t border-line"><td className="px-3 py-1" data-keep-words>{dayMonth(x[0])}</td>{list.map(([k, at]) => <td key={k} className="px-3 py-1 text-right">{x[at]}</td>)}</tr>)}</tbody></table></div></details>
    </Panel>
  );
}

const groupsOf = <T extends { group: string }>(cols: T[]) => Array.from(new Set(cols.map((c) => c.group))).map((g) => ({ g, n: cols.filter((c) => c.group === g).length }));
const starts = <T extends { group: string }>(cols: T[], i: number) => i > 0 && cols[i - 1].group !== cols[i].group;

/** Every hospital side by side: the number, and under it the change against the days before. */
export function Compare({ d }: { d: CockpitData }) {
  const cols = METRICS.filter((m) => m.kind !== 'rupees' || d.money); const rows = [...d.hospitals, d.all];
  const cell = (p: Place, m: Metric) => { const v = p.now[m.key]; const miss = missed(m, v, d.targets); return <><span className={cx('tabular-nums', miss === 'bad' ? 'font-semibold text-red-700' : miss === 'warn' ? 'font-semibold text-amber-800' : '')} title={miss ? `${m.label}: the target is ${show(m.kind, d.targets[m.target as string])}` : undefined} data-keep-words>{show(m.kind, v, true)}</span><span className="block leading-3"><MoveMark m={m} now={v} before={p.before[m.key]} /></span></>; };
  return (
    <Panel className="mt-3 overflow-hidden">
      <PanelHead title="Hospital by hospital" note="Under each number the change against the days before. Red and amber miss their target. Tap a hospital to open it." />
      <div className="hidden scroll-pl-52 overflow-x-auto md:block"><table className="w-full whitespace-nowrap text-grid">
        <thead><tr className="border-b border-line bg-slate-50 text-xs text-slate-600"><th rowSpan={2} className="sticky left-0 bg-slate-50 px-3 text-left font-medium">Hospital</th>{groupsOf(cols).map(({ g, n }, i) => <th key={g} colSpan={n} className={cx('px-1 pt-1.5 text-left font-semibold text-slate-800', i > 0 && 'border-l border-line')}>{g}</th>)}</tr>
          <tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{cols.map((m, i) => <th key={m.key} className={cx('px-1 pb-1.5 text-right font-medium', starts(cols, i) && 'border-l border-line', i === cols.length - 1 && 'pr-3')} title={m.help ? `${m.label}. ${m.help}` : m.label}>{m.short}</th>)}</tr></thead>
        <tbody>{rows.map((p) => { const cells = <>{cols.map((m, i) => <td key={m.key} className={cx('h-11 px-1 text-right leading-tight', starts(cols, i) && 'border-l border-line', i === cols.length - 1 && 'pr-3')}>{cell(p, m)}</td>)}</>; return p.id ? <HospitalRow key={p.id} id={p.id}><td className="sticky left-0 bg-white px-3 font-semibold" data-keep-words>{place(p.name)}</td>{cells}</HospitalRow> : <tr key="all" className="border-t-2 border-line bg-slate-50 font-medium"><td className="sticky left-0 bg-slate-50 px-3 font-semibold">All hospitals</td>{cells}</tr>; })}</tbody>
      </table></div>
      <table className="block w-full md:hidden"><tbody className="block">{d.hospitals.map((p) => <HospitalRow key={p.id} id={p.id as string}><td className="block px-3 py-2.5"><b className="text-name font-semibold" data-keep-words>{place(p.name)}</b><span className="mt-1 grid grid-cols-3 gap-x-3 gap-y-1.5">{cols.filter((m) => ['leads', 'opd', 'came', 'advised', 'yes', 'admitted', 'operated', 'beds', 'feedback'].includes(m.key)).map((m) => <span key={m.key}><span className="block text-xs text-slate-600">{m.short}</span><span className="text-grid font-semibold">{cell(p, m)}</span></span>)}</span></td></HospitalRow>)}</tbody></table>
    </Panel>
  );
}

/** The other numbers of one hospital or one doctor: how well it went, beside how much. */
export function Cells({ d, skip = [], ...at }: { d: CockpitData; skip?: string[] } & At) {
  const p = d.all; const cols = METRICS.filter((m) => (m.kind !== 'rupees' || d.money) && !SERIES.some(([k]) => k === m.key) && !skip.includes(m.key) && p.now[m.key] !== null);
  return (
    <Panel className="mt-3 overflow-hidden"><PanelHead title="How well it went" note="Red and amber miss their target." />
        <ul className={cx('cells grid grid-cols-2 sm:grid-cols-4', cols.length > 8 && 'xl:grid-cols-7')}>{cols.map((m) => {
          const v = p.now[m.key]; const miss = missed(m, v, d.targets); const n = m.of ? p.now[m.of] : null;
          const body = <><span className="block text-xs text-slate-600">{m.label}</span><span className="flex items-baseline gap-2"><b className={cx('text-num font-semibold tabular-nums', miss === 'bad' ? 'text-red-700' : miss === 'warn' ? 'text-amber-800' : '')} data-keep-words>{show(m.kind, v)}</b><MoveMark m={m} now={v} before={p.before[m.key]} /></span>
            <span className="block text-xs text-slate-500">{miss ? <><span>Target</span> <span data-keep-words>{show(m.kind, d.targets[m.target as string])}</span></> : n ? <><span data-keep-words>{n}</span> <span>{Number(n) === 1 ? 'answer' : 'answers'}</span></> : m.help ?? '\u00a0'}</span></>;
          const to = hrefOf(m, at); return <li key={m.key} className="bg-white">{to ? <Link href={to} className="block h-full px-3 py-2.5 hover:bg-slate-50">{body}</Link> : <div className="h-full px-3 py-2.5">{body}</div>}</li>;
        })}</ul></Panel>
  );
}

/** The doctors as one table. */
export function Doctors({ rows, days, sort, up, by, page, network, most, all }: { rows: GridRow[]; days: Record<string, string>; sort: string; up: boolean; by: (key: string, up: boolean) => string; /** The page of one doctor. */ page: (id: string) => string; network: boolean; most?: number; all?: string }) {
  const name: NumCol<GridRow> = { key: 'name', label: 'Doctor', v: (r) => plain(r.consultant_name), sub: (r) => [r.speciality_name, network ? place(r.centre_name) : null, r.is_visiting ? 'visiting' : null].filter(Boolean).join(', '), href: (r) => page(r.consultant_id) };
  return <NumTable title="Doctors" note="Tap a number to open its patients, a name for all numbers of the doctor. The head of a column sorts." cols={[name, ...doctorCols(days)]} rows={rows} keyOf={(r) => r.consultant_id} sort={sort} up={up} by={by} most={most} all={all} none="No doctor to show. Doctors are added in Settings." />;
}
