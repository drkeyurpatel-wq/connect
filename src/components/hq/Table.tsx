import { ArrowLeft } from 'lucide-react';
import Link from '@/components/shared/Link';
import { cx, Panel } from './ui';

/** A cell that gives null has nothing to say: a dash on a computer, left out on a phone. `desk`: only on a computer. `act`: the cell holds a button of its own, which stays above the link of the row. `main`: this cell heads the card on a phone (the first one does, if none says so). */
export type TCol<R> = { key: string; label: string; w?: number; right?: boolean; act?: boolean; main?: boolean; desk?: boolean; cell: (r: R) => React.ReactNode };
/**
 * A plain table for finished work and comparisons: the look of the queue without its machinery. The first cell carries the link, so the
 * whole row can be pressed. On a phone each row becomes a short card with the names of the columns.
 */
export function Table<R extends { id: string }>({ id, cols, rows, href, none, way, tight }: { id?: string; cols: TCol<R>[]; rows: R[]; href?: (r: R) => string | null; none: string; /** What to press when there is nothing: a button under the words. */ way?: React.ReactNode; /** Rows of one line: lower on a computer. */ tight?: boolean }) {
  const head = Math.max(0, cols.findIndex((c) => c.main));
  if (rows.length === 0) return <Panel className="mt-3 px-4 py-10 text-center first:mt-0"><p className="text-head font-semibold">{none}</p>{way ? <div className="mt-3 flex justify-center">{way}</div> : null}</Panel>;
  return (
    <Panel className="mt-3 overflow-hidden first:mt-0">
      <table className="block w-full border-collapse text-left text-grid md:table">
        <thead className="hidden md:table-header-group"><tr className="border-b border-line bg-slate-50 text-xs text-slate-600">{cols.map((c) => <th key={c.key} style={c.w ? { width: c.w } : undefined} className={cx('h-8 px-3 font-medium', c.right && 'text-right')}>{c.label}</th>)}</tr></thead>
        <tbody id={id} className="block md:table-row-group">{rows.map((r) => {
          const to = href?.(r) ?? null;
          return (
            <tr key={r.id} className="relative flex flex-col border-b border-line px-1 py-2 last:border-0 hover:bg-slate-50 md:table-row md:p-0">{cols.map((c, i) => { const v = c.cell(r); const empty = v === null; return (
              <td key={c.key} className={cx('px-3 py-0.5 md:table-cell md:align-middle', tight ? 'md:h-8 md:py-1' : 'md:h-11 md:py-1.5', i === head ? 'order-first block' : c.desk || empty ? 'hidden' : 'flex items-baseline justify-between gap-4 md:table-cell', c.right && 'tabular-nums md:whitespace-nowrap md:text-right', c.act && 'md:text-right')}>
                {i !== head && c.label ? <span className="shrink-0 text-xs text-slate-500 md:hidden">{c.label}</span> : null}{empty ? <span className="text-slate-400">–</span> : i === head && to ? <Link href={to} className="after:absolute after:inset-0">{v}</Link> : <span className={c.act ? 'relative z-10 ml-auto inline-block' : cx('min-w-0 md:contents', i === head ? 'block' : 'text-right', !c.right && 'md:text-left')}>{v}</span>}</td>); })}</tr>);
        })}</tbody>
      </table>
    </Panel>
  );
}

/** The top of a page that belongs to a queue: the way back, the name, and the tools of the page. */
export function SubHead({ back, backTo, title, note, children }: { back: string; backTo: string; title: string; note?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <header>
      <Link href={backTo} className="inline-flex min-h-8 items-center gap-1 text-grid font-medium text-teal-800 hover:underline print:hidden"><ArrowLeft className="h-3.5 w-3.5" aria-hidden /><span>{back}</span></Link>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">{title}</h1>{note ? <p className="text-grid text-slate-600">{note}</p> : null}{children ? <div className="flex min-w-0 max-w-full sm:ml-auto flex-wrap items-center gap-2">{children}</div> : null}</div>
    </header>
  );
}

/** Patient in two lines, as in the queue. */
export function PatientCell({ name, h1, age }: { name: string; h1: string; age?: string }) {
  return <span className="block" data-keep-words><b className="font-semibold">{name}</b><span className="block whitespace-nowrap text-xs text-slate-500">{age ? `${age}, ${h1}` : h1}</span></span>;
}
