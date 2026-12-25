'use client';

import { ArrowDown, ArrowUp } from 'lucide-react';
import { plain } from '@/lib/line';
import { cx } from './ui';

/**
 * The table behind every work queue. Two lines a row, sixteen patients on a laptop screen, the chosen row open beside it.
 * Sorting, paging and filters are done by the server; the table only shows what it was given.
 */
export type Col<R> = { key: string; label: string; w: number; grow?: boolean; right?: boolean; sort?: boolean; cell: (r: R) => React.ReactNode };

export function Grid<R extends { id: string }>({ cols, rows, open, onOpen, picked, onPick, sort, onSort, late }: {
  cols: Col<R>[]; rows: R[]; open?: string | null; onOpen?: (id: string) => void; picked?: Set<string>; onPick?: (ids: string[], on: boolean) => void; sort?: { key: string; up: boolean }; onSort?: (key: string) => void; late?: (r: R) => boolean;
}) {
  const all = Boolean(picked && rows.length > 0 && rows.every((r) => picked.has(r.id)));
  return (
    <div className="overflow-x-auto" role="region" aria-label="Patients" tabIndex={-1}>
      <table className="w-full table-fixed border-collapse text-grid" style={{ minWidth: cols.reduce((a, c) => a + c.w, picked ? 34 : 0) }}>
        <colgroup>{picked ? <col style={{ width: 34 }} /> : null}{cols.map((c) => <col key={c.key} style={c.grow ? undefined : { width: c.w }} />)}</colgroup>
        <thead><tr className="border-b border-line bg-slate-50 text-xs text-slate-600">
          {picked ? <th className="pl-3"><input type="checkbox" aria-label="Choose all on this page" checked={all} onChange={(e) => onPick?.(rows.map((r) => r.id), e.target.checked)} className="h-3.5 w-3.5 align-middle" /></th> : null}
          {cols.map((c) => <th key={c.key} aria-sort={sort?.key === c.key ? (sort.up ? 'ascending' : 'descending') : undefined} className={cx('h-8 px-2 font-medium', c.right ? 'text-right' : 'text-left')}>
            {c.sort ? <button type="button" onClick={() => onSort?.(c.key)} className={cx('inline-flex items-center gap-0.5 hover:text-slate-900', sort?.key === c.key && 'font-semibold text-slate-900')}>{c.label}{sort?.key === c.key ? sort.up ? <ArrowUp className="h-3 w-3" aria-hidden /> : <ArrowDown className="h-3 w-3" aria-hidden /> : null}</button> : c.label}</th>)}
        </tr></thead>
        <tbody>{rows.map((r) => {
          const on = open === r.id; const sel = picked?.has(r.id);
          return (
            <tr key={r.id} onClick={() => onOpen?.(r.id)} aria-selected={on} className={cx('h-11 cursor-pointer border-b border-line align-middle', on ? 'bg-teal-50' : sel ? 'bg-ai-50' : 'hover:bg-slate-50')}>
              {picked ? <td className={cx('pl-3', on ? 'shadow-[inset_3px_0_0_#0f766e]' : late?.(r) ? 'shadow-[inset_3px_0_0_#dc2626]' : '')}><input type="checkbox" aria-label="Choose this patient" checked={Boolean(sel)} onClick={(e) => e.stopPropagation()} onChange={(e) => onPick?.([r.id], e.target.checked)} className="h-3.5 w-3.5 align-middle" /></td> : null}
              {cols.map((c) => <td key={c.key} className={cx('overflow-hidden px-2 leading-tight', c.right && 'text-right tabular-nums')}>{c.cell(r)}</td>)}
            </tr>);
        })}</tbody>
      </table>
    </div>
  );
}

/** Two lines in one cell: what it is, and the detail under it. */
export function Two({ a, b, tone }: { a: React.ReactNode; b?: React.ReactNode; tone?: string }) {
  return <><span className={cx('block truncate', tone)}>{a}</span>{b ? <span className="block truncate text-xs text-slate-500">{b}</span> : null}</>;
}

/** The name of a piece of work. The part that is the same for everybody can be shown in Gujarati or Hindi; names, tests and beds stay as they are. */
export function WorkTitle({ title, type }: { title: string; type: string }) {
  const t = title.replace(/ · /g, ', ');
  if (t === type) return <span>{type}</span>;
  if (t.startsWith(type)) return <><span>{type}</span><span data-keep-words>{plain(t.slice(type.length))}</span></>;
  return <span data-keep-words>{plain(t)}</span>;
}
