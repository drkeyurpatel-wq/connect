import { X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { dayMonth } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { daysOf, LEAKS, PARTS, share, type Cut, type Part, type Week } from '@/lib/leaks';
import { plain, place } from '@/lib/line';
import { cx, Panel, PanelHead } from './ui';

export const FILL: Record<Part, string> = { done: 'bg-teal-700', open: 'bg-amber-400', lost: 'bg-red-600', elsewhere: 'bg-slate-400' };
export const n = (v: number) => v.toLocaleString('en-IN');
export const rupees = (v: number | null | undefined) => (v ? formatRupeesShort(v) : null);

/** How it ended, as one bar. The numbers stand beside it, so the colours never say anything alone. */
export function EndBar({ of, className }: { of: Record<Part, number>; className?: string }) {
  return <span className={cx('flex h-3 gap-px overflow-hidden rounded-sm bg-slate-100', className)} aria-hidden>{PARTS.filter((p) => of[p] > 0).map((p) => <span key={p} className={FILL[p]} style={{ flexGrow: of[p], flexBasis: 2 }} />)}</span>;
}

/** Day by day or week by week: the height is how many began, the colours how they ended. The latest is on the right. */
export function Weeks({ weeks, step, to, from, link, h = 28, wide }: { weeks: Week[]; step: number; to: string; from: string; link: string; h?: number; wide?: boolean }) {
  const w = LEAKS[link]; const top = Math.max(1, ...weeks.map(([, a, b, c]) => a + b + c)); const count = Math.ceil((Math.round((Date.parse(to) - Date.parse(from)) / 864e5) + 1) / step);
  const all: Week[] = Array.from({ length: count }, (_, i) => { const k = count - 1 - i; return weeks.find(([x]) => x === k) ?? [k, 0, 0, 0]; }); const px = (v: number) => Math.round((v / top) * h);
  return (
    <span className={cx('block', wide ? 'w-full' : 'w-28')}>
      <span className={cx('flex items-end', wide ? 'gap-1.5' : 'gap-0.5')} style={{ height: h }}>{all.map(([k, done, open, lost]) => {
        const d = daysOf(k, step, to, from); const total = done + open + lost;
        return (
          <span key={k} className="flex min-w-0 flex-1 flex-col justify-end gap-px" style={{ height: h }} title={`${dayMonth(d.from)}${d.from === d.to ? '' : ` – ${dayMonth(d.to)}`}: ${n(total)} in all, ${n(done)} ${w.done} (${share(done, total)}%), ${n(open)} ${w.open}, ${n(lost)} lost`}>
            {lost > 0 ? <span className="rounded-t-sm bg-red-600" style={{ height: Math.max(1, px(lost)) }} /> : null}{open > 0 ? <span className="bg-amber-400" style={{ height: Math.max(1, px(open)) }} /> : null}{done > 0 ? <span className="bg-teal-700" style={{ height: Math.max(1, px(done)) }} /> : null}
          </span>);
      })}</span>
      {wide ? <span className="mt-1 flex justify-between text-tiny text-slate-500" data-keep-words><span>{dayMonth(from)}</span><span>{dayMonth(to)}</span></span> : null}
    </span>
  );
}

/** The same numbers cut by hospital, doctor, speciality or source. A line that is chosen filters the whole page; choosing it again takes it off. */
export function ByPanel({ title, rows, chosen, to, most = 8, link }: { title: string; rows: Cut[]; chosen: string | null; to: (id: string | null) => string; most?: number; link: string }) {
  if (rows.length < 2 && !chosen) return null;
  const first = rows.slice(0, most); const picked = rows.find((r) => r.id === chosen); const shown = picked && !first.includes(picked) ? [...first, picked] : first; const rest = rows.filter((r) => !shown.includes(r)); const w = LEAKS[link];
  const line = (r: Cut) => {
    const on = r.id === chosen;
    return (
      <li key={r.id}><Link href={to(on ? null : r.id)} aria-current={on ? 'true' : undefined} className={cx('grid grid-cols-[minmax(0,1fr)_3.25rem_2.75rem_2.75rem] items-center gap-x-2 px-3 py-1.5 text-grid', on ? 'bg-teal-50 font-semibold' : 'hover:bg-slate-50')}>
        <span className="flex min-w-0 items-center gap-1"><span className="truncate" data-keep-words>{plain(place(r.name))}</span>{on ? <X className="h-3.5 w-3.5 shrink-0 text-teal-800" aria-label="Take this filter off" /> : null}</span>
        <span className="text-right tabular-nums text-slate-600">{n(r.total)}</span><span className="text-right font-medium tabular-nums text-teal-800">{share(r.done, r.total)}%</span><span className={cx('text-right tabular-nums', r.lost > 0 ? 'text-red-700' : 'text-slate-500')}>{share(r.lost, r.total)}%</span></Link></li>);
  };
  return (
    <Panel>
      <PanelHead title={title} />
      <p className="grid grid-cols-[minmax(0,1fr)_3.25rem_2.75rem_2.75rem] gap-x-2 px-3 pt-1.5 text-xs text-slate-500"><span /><span className="text-right">In all</span><span className="text-right" title={w.done}>Done</span><span className="text-right">Lost</span></p>
      <ul className="pb-1">{shown.map(line)}</ul>
      {rest.length > 0 ? <details className="border-t border-line"><summary className="cursor-pointer px-3 py-2 text-xs font-medium text-teal-800"><span data-keep-words>{rest.length}</span> <span>more</span></summary><ul className="pb-1">{rest.map(line)}</ul></details> : null}
    </Panel>
  );
}
