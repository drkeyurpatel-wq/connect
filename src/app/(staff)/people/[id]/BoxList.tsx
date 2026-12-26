import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { btn, Chip, Panel, PanelHead, type Tone } from '@/components/hq/ui';

export type BoxRow = { id: string; href: string; /** The day, on the left. */ when: string; what: string; more?: string | null; state: string; tone?: Tone };
/** One kind of visit on the chart: the last ones, each opening its own page, and the button that adds one. */
export function BoxList({ title, rows, none, add }: { title: string; rows: BoxRow[]; none: string; add?: { href: string; label: string } | null }) {
  return (
    <Panel><PanelHead title={title}>{add ? <Link href={add.href} className={btn()}><Plus className="h-4 w-4" aria-hidden /><span>{add.label}</span></Link> : null}</PanelHead>
      {rows.length === 0 ? <p className="px-3 py-5 text-center text-grid text-slate-600">{none}</p> : (
        <ul className="divide-y divide-line text-grid">{rows.map((r) => <li key={r.id}><Link href={r.href} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-1.5 hover:bg-slate-50 max-lg:min-h-11"><span className="w-[118px] shrink-0 tabular-nums" data-keep-words>{r.when}</span><span className="min-w-0 flex-1 basis-40 truncate"><span className="font-medium">{r.what}</span>{r.more ? <span className="text-slate-600" data-keep-words>, {r.more}</span> : null}</span><Chip tone={r.tone ?? 'none'}>{r.state}</Chip></Link></li>)}</ul>)}
    </Panel>
  );
}
