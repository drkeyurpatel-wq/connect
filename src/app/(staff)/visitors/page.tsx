import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Panel, PanelHead } from '@/components/hq/ui';
import { clock } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { addressOf, anyHas, pageOf, rowsOf, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { Gate } from './Gate';

type Inside = { id: string; admission_id: string; kind: string; name: string; last_in_at: string | null };
const SIZE = 30;

/** The visitor gate: scan passes in and out, and see who is inside now. */
export default async function VisitorsPage({ searchParams }: { searchParams: { q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('visitor.scan')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page, SIZE); const crm = createClient().schema('crm');
  let list = crm.from('visitor_pass').select('id, admission_id, kind, name, last_in_at', { count: 'exact' }).eq('inside', true).is('stopped_at', null).is('deleted_at', null).order('last_in_at', { ascending: false }).order('id').range(from, to);
  if (centre) list = list.eq('centre_id', centre); if (q) list = list.or(anyHas(['name', 'short_code'], q));
  const [found, numbers] = await Promise.all([list, crm.rpc('gate_numbers', { p_centre: centre })]); const n = (numbers.data ?? { inside: 0, let_in: 0, refused: 0 }) as { inside: number; let_in: number; refused: number }; const inside = (found.data ?? []) as Inside[]; const stays = permissions.has('bed.view');
  return (
    <div>
      <ListHead title="Visitor gate" note={permissions.has('masters.manage') ? <Link href="/settings/visiting-hours" className="font-medium text-teal-800 hover:underline">Visiting hours</Link> : null} />
      <Facts items={[{ label: 'Inside now', value: n.inside.toLocaleString('en-IN') }, { label: 'Let in today', value: n.let_in.toLocaleString('en-IN') }, { label: 'Turned back today', value: n.refused.toLocaleString('en-IN'), tone: n.refused > 0 ? 'warn' : undefined }]} />
      <div className="mt-3 grid items-start gap-3 lg:grid-cols-2">
        <Panel className="p-3"><Gate /></Panel>
        <Panel>
          <PanelHead title="Inside now" note={<span data-keep-words>{(found.count ?? 0).toLocaleString('en-IN')}</span>} />
          <div className="border-b border-line p-2"><Find path="/visitors" q={q} label="Name or pass code" /></div>
          {inside.length === 0 ? <p className="px-3 py-8 text-center text-grid text-slate-600">{q ? 'Nobody fits.' : 'Nobody with a pass is inside.'}</p> : (
            <ul className="divide-y divide-line text-grid">{inside.map((p) => (
              <li key={p.id} className="flex min-h-11 items-center gap-2 px-3 py-1.5 md:min-h-9"><span className="min-w-0 flex-1 truncate">{stays ? <Link href={`/inpatients/${p.admission_id}?tab=family#visitors`} className="font-semibold text-teal-800 hover:underline"><span data-keep-words>{p.name}</span></Link> : <b className="font-semibold" data-keep-words>{p.name}</b>} <span className="text-slate-500">{p.kind === 'attendant' ? 'attendant' : 'visitor'}</span></span>{p.last_in_at ? <span className="shrink-0 text-slate-600"><span>since</span> <span data-keep-words>{clock(p.last_in_at)}</span></span> : null}</li>))}</ul>)}
          <div className="px-3 pb-2"><Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => addressOf('/visitors', { q, page: p })} /></div>
          <p className="border-t border-line px-3 py-2 text-xs text-slate-500">Passes are given on the page of the patient in bed, under “Family”.</p>
        </Panel>
      </div>
    </div>
  );
}
