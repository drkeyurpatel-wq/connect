import { ArrowDown, ArrowUp, ChevronRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { sortRows, textOfCell, totalOf, type NumCol } from '@/lib/num-table';
import { btn, cx, Panel, PanelHead } from './ui';

/**
 * Rows compared by their numbers: people, wards, hospitals. The head of a column sorts by it, a number opens the list behind it, and the last
 * line is everything together. On a phone every row is a small card with the names of the numbers.
 */
export function NumTable<R>({ id, title, note, cols, rows, keyOf, sort, up, by, none, most, all, total, names = true, children }: {
  id?: string; title: string; note?: React.ReactNode; cols: NumCol<R>[]; rows: R[]; keyOf: (r: R) => string; sort: string; up: boolean; /** The address sorted by a column. */ by: (key: string, up: boolean) => string; none: string; most?: number; /** Where all rows are, when only the first ones are shown. */ all?: string; /** The name of the last line. */ total?: string; /** The first column holds names, which are not translated. */ names?: boolean; children?: React.ReactNode;
}) {
  if (rows.length === 0) return <Panel className="mt-3"><PanelHead title={title} /><p className="px-4 py-8 text-center text-grid text-slate-600">{none}</p></Panel>;
  const [first, ...rest] = cols; const list = sortRows(rows, cols, sort, up); const shown = most ? list.slice(0, most) : list; const grouped = rest.some((c) => c.group);
  const starts = (i: number) => i > 0 && Boolean(rest[i].group) && rest[i - 1].group !== rest[i].group; const groups = Array.from(new Set(rest.map((c) => c.group ?? ''))).map((g) => ({ g, n: rest.filter((c) => (c.group ?? '') === g).length }));
  const tops = new Map(rest.filter((c) => c.bar).map((c) => [c.key, Math.max(1, ...rows.map((r) => Number(c.v(r)) || 0))]));
  const head = (c: NumCol<R>, right: boolean) => { const on = sort === c.key; const Icon = up ? ArrowUp : ArrowDown; const words = c === first || c.kind === 'text'; return <Link href={by(c.key, on ? !up : words)} title={c.help} className={cx('inline-flex items-center gap-0.5 hover:text-slate-900 hover:underline', right && 'flex-row-reverse', on && 'font-semibold text-slate-900')}><span>{c.label}</span>{on ? <Icon className="h-3 w-3" aria-hidden /> : null}</Link>; };
  const aria = (key: string) => (sort === key ? (up ? 'ascending' : 'descending') : undefined) as 'ascending' | 'descending' | undefined;
  const cell = (r: R, c: NumCol<R>) => { const v = c.v(r); const to = v ? c.href?.(r) : null; const sub = c.sub?.(r); const look = cx('tabular-nums', c.bad?.(r) && 'font-semibold text-red-700'); return <>{to ? <Link href={to} className={cx(look, 'hover:underline')} data-keep-words>{textOfCell(c, v)}</Link> : <span className={look} data-keep-words>{textOfCell(c, v)}</span>}{sub ? <span className="block text-tiny tabular-nums text-slate-500" data-keep-words>{sub}</span> : null}</>; };
  const name = (r: R) => { const to = first.href?.(r); const sub = first.sub?.(r); const t = textOfCell(first, first.v(r)); return <>{to ? <Link href={to} className="font-semibold hover:underline" {...(names ? { 'data-keep-words': '' } : {})}>{t}</Link> : <span className="font-semibold" {...(names ? { 'data-keep-words': '' } : {})}>{t}</span>}{sub ? <span className="block truncate text-tiny text-slate-500">{sub}</span> : null}</>; };
  const small = rest.filter((c) => !c.desk);
  return (
    <Panel id={id} className="mt-3 overflow-hidden">
      <PanelHead title={title} note={note}>{children}{all && rows.length > shown.length ? <Link href={all} className={btn('quiet')}><span>All</span> <span data-keep-words>{rows.length}</span><ChevronRight className="h-4 w-4" aria-hidden /></Link> : null}</PanelHead>
      <div className="hidden scroll-pl-52 overflow-x-auto md:block"><table className="w-full whitespace-nowrap text-grid">
        <thead>
          {grouped ? <tr className="border-b border-line bg-slate-50 text-xs text-slate-600"><th rowSpan={2} aria-sort={aria(first.key)} className="sticky left-0 bg-slate-50 px-3 text-left font-medium">{head(first, false)}</th>{groups.map(({ g, n }, i) => <th key={g} colSpan={n} className={cx('px-2 pt-1.5 text-left font-semibold text-slate-800', i > 0 && 'border-l border-line')}>{g}</th>)}</tr> : null}
          <tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{grouped ? null : <th aria-sort={aria(first.key)} className="sticky left-0 h-8 bg-slate-50 px-3 text-left font-medium">{head(first, false)}</th>}{rest.map((c, i) => <th key={c.key} aria-sort={aria(c.key)} className={cx('px-2 font-medium', grouped && 'pb-1.5', c.kind === 'text' ? 'text-left' : 'text-right', starts(i) && 'border-l border-line', i === rest.length - 1 && 'pr-3')}>{head(c, c.kind !== 'text')}</th>)}</tr></thead>
        <tbody>{shown.map((r) => <tr key={keyOf(r)} className="group border-b border-line last:border-0 hover:bg-slate-50"><td className="sticky left-0 max-w-[16rem] truncate bg-white px-3 group-hover:bg-slate-50">{name(r)}</td>{rest.map((c, i) => <td key={c.key} className={cx('relative h-11 px-2 leading-tight', c.kind === 'text' ? 'text-left' : 'text-right', starts(i) && 'border-l border-line', i === rest.length - 1 && 'pr-3')}>{c.bar && Number(c.v(r)) > 0 ? <span className="pointer-events-none absolute inset-y-2.5 right-1 rounded-sm bg-teal-100/70" style={{ width: `calc(${(100 * Number(c.v(r))) / (tops.get(c.key) ?? 1)}% - 0.5rem)` }} aria-hidden /> : null}<span className="relative">{cell(r, c)}</span></td>)}</tr>)}
          {total ? <tr className="border-t-2 border-line bg-slate-50 font-semibold"><td className="sticky left-0 bg-slate-50 px-3">{total}</td>{rest.map((c, i) => <td key={c.key} className={cx('h-10 px-2 tabular-nums', c.kind === 'text' ? 'text-left' : 'text-right', starts(i) && 'border-l border-line', i === rest.length - 1 && 'pr-3')} data-keep-words>{c.kind === 'text' ? '' : textOfCell(c, totalOf(c, rows))}</td>)}</tr> : null}</tbody>
      </table></div>
      <ul className="divide-y divide-line md:hidden">{shown.map((r) => <li key={keyOf(r)} className="px-3 py-2.5"><div className="text-name">{name(r)}</div><div className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-grid">{small.map((c) => <span key={c.key} className="min-w-0"><span className="block truncate text-xs text-slate-600">{c.label}</span>{cell(r, c)}</span>)}</div></li>)}
        {total ? <li className="bg-slate-50 px-3 py-2.5"><b className="text-name font-semibold">{total}</b><div className="mt-1.5 grid grid-cols-3 gap-x-3 gap-y-1.5 text-grid font-semibold">{small.filter((c) => c.kind !== 'text').map((c) => <span key={c.key} className="min-w-0"><span className="block truncate text-xs font-normal text-slate-600">{c.label}</span><span className="tabular-nums" data-keep-words>{textOfCell(c, totalOf(c, rows))}</span></span>)}</div></li> : null}</ul>
    </Panel>
  );
}

/** Reasons or kinds with how often each came, the most frequent first. The bar is the share of the largest. */
export function Reasons({ title, note, rows, href }: { title: string; note?: React.ReactNode; rows: { name: string; n: number; more?: string | null }[]; href?: (name: string) => string | null }) {
  if (rows.length === 0) return null; const sum = rows.reduce((t, r) => t + r.n, 0); const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Panel className="mt-3 overflow-hidden"><PanelHead title={title} note={note} />
      <ul className="py-1">{rows.map((r) => { const to = href?.(r.name); const body = <><span className="flex items-baseline justify-between gap-3 text-grid"><span className="min-w-0 truncate">{r.name}</span><span className="shrink-0 tabular-nums" data-keep-words><b className="font-semibold">{r.n.toLocaleString('en-IN')}</b> <span className="text-xs text-slate-500">{Math.round((100 * r.n) / Math.max(1, sum))}%{r.more ? `, ${r.more}` : ''}</span></span></span><span className="mt-0.5 block h-1 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-700" style={{ width: `${(100 * r.n) / top}%` }} /></span></>; return <li key={r.name}>{to ? <Link href={to} className="block px-3 py-1.5 hover:bg-slate-50">{body}</Link> : <div className="px-3 py-1.5">{body}</div>}</li>; })}</ul></Panel>
  );
}

/** Names with how often each came, the most frequent first; every line opens its list. */
export function NumRows({ title, note, rows }: { title: string; note?: React.ReactNode; rows: { name: string; n: number; href: string }[] }) {
  if (rows.length === 0) return null; const top = Math.max(1, ...rows.map((r) => r.n));
  return (
    <Panel className="overflow-hidden"><PanelHead title={title} note={note} />
      <ul className="py-1">{rows.map((r) => <li key={r.name}><Link href={r.href} className="block px-3 py-1.5 hover:bg-slate-50"><span className="flex items-baseline justify-between gap-3 text-grid"><span className="min-w-0 truncate">{r.name}</span><b className="shrink-0 font-semibold tabular-nums" data-keep-words>{r.n.toLocaleString('en-IN')}</b></span><span className="mt-1 block h-1 overflow-hidden rounded-full bg-slate-100" aria-hidden><span className="block h-full rounded-full bg-teal-600" style={{ width: `${(r.n / top) * 100}%` }} /></span></Link></li>)}</ul>
    </Panel>
  );
}
