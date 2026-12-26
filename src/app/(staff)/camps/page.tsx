import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { ListHead, Pager } from '@/components/hq/List';
import { Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { addressOf, pageOf, SIZE } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Camp = { id: string; name: string; starts_on: string | null; active: boolean; centre_name: string | null; screened: number; needs_doctor: number; came: number; admitted: number };
const share = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)}%` : '');

/** Health camps, newest first: how many people were screened, how many should see a doctor, and how many came. */
export default async function CampsPage({ searchParams }: { searchParams: { page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('camp.screen') && !permissions.has('marketing.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const page = pageOf(searchParams.page);
  const { data, error } = await createClient().schema('crm').rpc('camp_list', { p_centre: centre, p_page: page, p_size: SIZE }); const list = (data ?? { total: 0, rows: [] }) as { total: number; rows: Camp[] };
  return (
    <div>
      <ListHead title="Health camps" note={<span>Open the camp you are at to screen people.</span>}>
        {permissions.has('marketing.manage') ? <Link href="/marketing/new?kind=camp" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Add a camp</span></Link> : null}
      </ListHead>
      {error ? <Failed /> : (
        <Table rows={list.rows} href={(c) => `/camps/${c.id}`} none="No camps yet. The marketing team adds them." cols={[
          { key: 'n', label: 'Camp', cell: (c) => <span className="block"><b className="font-semibold" data-keep-words>{plain(c.name)}</b>{c.active ? null : <> <Chip>Finished</Chip></>}<span className="block text-xs text-slate-500" data-keep-words>{[c.starts_on ? dayMonth(c.starts_on) : null, centre ? null : place(c.centre_name)].filter(Boolean).join(', ')}</span></span> },
          { key: 's', label: 'Screened', right: true, cell: (c) => c.screened.toLocaleString('en-IN') },
          { key: 'd', label: 'To see a doctor', right: true, cell: (c) => <span className={c.needs_doctor > 0 ? 'font-semibold text-amber-800' : ''}>{c.needs_doctor.toLocaleString('en-IN')}</span> },
          { key: 'o', label: 'Came to OPD', right: true, cell: (c) => <span>{c.came.toLocaleString('en-IN')}<span className="block text-xs text-slate-500" data-keep-words>{share(c.came, c.screened)}</span></span> },
          { key: 'a', label: 'Admitted', right: true, cell: (c) => c.admitted.toLocaleString('en-IN') },
        ]} />)}
      <Pager page={page} size={SIZE} total={list.total} to={(p) => addressOf('/camps', { page: p })} />
    </div>
  );
}
