import { Search } from 'lucide-react';
import Link from '@/components/shared/Link';
import { btn, cx, Panel } from './ui';

export type Fact = { label: string; value: React.ReactNode; note?: React.ReactNode; tone?: 'bad' | 'warn'; href?: string; on?: boolean };
/** The numbers above a list. Each number opens the rows behind it. */
export function Facts({ items }: { items: Fact[] }) {
  return (
    <Panel className="mt-3 flex flex-wrap gap-px overflow-hidden bg-line">
      {items.map((f) => {
        const body = <><span className="block text-xs text-slate-600">{f.label}</span><span className={cx('block text-num font-semibold tabular-nums', f.tone === 'bad' ? 'text-red-700' : f.tone === 'warn' ? 'text-amber-800' : '')}>{f.value}</span>{f.note ? <span className="block text-xs text-slate-500">{f.note}</span> : null}</>;
        const look = cx('min-w-[8.5rem] flex-1 px-3 py-2.5', f.on ? 'bg-teal-50 shadow-[inset_0_-2px_0_#0f766e]' : 'bg-white');
        return f.href ? <Link key={f.label} href={f.href} aria-current={f.on ? 'page' : undefined} className={cx(look, !f.on && 'hover:bg-slate-50')}>{body}</Link> : <div key={f.label} className={look}>{body}</div>;
      })}
    </Panel>
  );
}

/** Looks through the whole list in the database, not only through what is on the screen. `keep` stays in the address. */
export function Find({ path, q, label, keep }: { path: string; q: string; label: string; keep?: Record<string, string | null | undefined> }) {
  const kept = Object.entries(keep ?? {}).filter((x): x is [string, string] => Boolean(x[1]));
  const clean = kept.length > 0 ? `${path}?${new URLSearchParams(kept).toString()}` : path;
  return (
    <form action={path} role="search" className="flex w-full items-center gap-2 sm:w-auto">
      {kept.map(([k, v]) => <input key={k} type="hidden" hidden name={k} value={v} />)}
      <label className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2 focus-within:border-brand sm:w-72 sm:flex-none md:h-8">
        <Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden />
        <input name="q" defaultValue={q} placeholder={label} aria-label={label} className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none md:text-grid" />
      </label>
      <button type="submit" className={cx(btn(), 'h-11 md:h-8')}>Find</button>
      {q ? <Link href={clean} className={cx(btn('quiet'), 'h-11 md:h-8')}>Show all</Link> : null}
    </form>
  );
}

/** Which rows of how many, and the way to the others. Nothing is cut off without saying so. */
export function Pager({ page, size, total, to }: { page: number; size: number; total: number; to: (page: number) => string }) {
  if (total <= size && page === 0) return null;
  const from = page * size; const last = Math.max(0, Math.ceil(total / size) - 1); const look = cx(btn(), 'h-11 md:h-8'); const off = cx(look, 'pointer-events-none opacity-50');
  return (
    <nav aria-label="Pages" className="mt-2 flex items-center gap-3 text-xs text-slate-600">
      {from < total ? <span className="tabular-nums" data-keep-words>{(from + 1).toLocaleString('en-IN')}–{Math.min(from + size, total).toLocaleString('en-IN')} / {total.toLocaleString('en-IN')}</span> : <span>Nothing on this page.</span>}
      <span className="ml-auto flex gap-1.5">
        {page > last ? <Link href={to(1)} className={look}>First page</Link> : <>
          {page > 0 ? <Link href={to(page)} className={look}>Back</Link> : <span aria-disabled className={off}>Back</span>}
          {page < last ? <Link href={to(page + 2)} className={look}>Next</Link> : <span aria-disabled className={off}>Next</span>}</>}
      </span>
    </nav>
  );
}

/** The top of a list: its name, one line about it, and what can be added. */
export function ListHead({ title, note, children }: { title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <h1 className="text-xl font-semibold tracking-tight">{title}</h1>{note ? <p className="text-grid text-slate-600">{note}</p> : null}
      {children ? <div className="flex min-w-0 max-w-full sm:ml-auto flex-wrap items-center gap-2">{children}</div> : null}
    </header>
  );
}

/** The views of a list on the left, its search on the right. */
export function Bar({ children }: { children: React.ReactNode }) {
  return <div className="mt-3 flex flex-wrap items-center gap-2 [&>form]:sm:ml-auto">{children}</div>;
}
