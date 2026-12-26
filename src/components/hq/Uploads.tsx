import Link from '@/components/shared/Link';
import { clock, dayMonth } from '@/lib/due';
import { Chip, Panel, PanelHead } from './ui';

export type UploadRow = { id: string; file_name: string; created_at: string; rows_total: number; rows_new: number; finished_at: string | null };
/** The last files that were uploaded, each with what came of it. */
export function EarlierUploads({ rows, base }: { rows: UploadRow[]; base: string }) {
  return (
    <Panel><PanelHead title="Earlier uploads" />{rows.length === 0 ? <p className="p-3 text-grid text-slate-600">No file has been uploaded yet.</p> : (
      <ul className="divide-y divide-line">{rows.map((b) => <li key={b.id}><Link href={`${base}/${b.id}`} className="block px-3 py-2 text-grid hover:bg-slate-50"><span className="block break-words font-medium" data-keep-words>{b.file_name}</span><span className="block text-xs text-slate-600"><span data-keep-words>{dayMonth(b.created_at)}, {clock(b.created_at)}.</span> <span data-keep-words>{b.rows_new.toLocaleString('en-IN')}</span> <span>new of</span> <span data-keep-words>{b.rows_total.toLocaleString('en-IN')}</span></span>{b.finished_at ? null : <span className="mt-1 block"><Chip tone="warn">Not finished</Chip></span>}</Link></li>)}</ul>)}</Panel>
  );
}
/** "3:why|7:why" from the address of a result page: the rows that were left out before sending. */
export const leftOut = (first?: string) => (first ?? '').split('|').filter((s) => s.includes(':')).slice(0, 50).map((s) => { const i = s.indexOf(':'); return { row: s.slice(0, i), why: s.slice(i + 1).slice(0, 120) }; }).filter((s) => /^[0-9]+$/.test(s.row));
