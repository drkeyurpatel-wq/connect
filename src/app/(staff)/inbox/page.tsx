import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import Link from '@/components/shared/Link';
import { Bar, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { clock, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

const VIEWS = [['mine', 'Mine'], ['unassigned', 'Nobody has it'], ['open', 'All open'], ['closed', 'Closed']] as const;
type View = (typeof VIEWS)[number][0];
type Row = { id: string; full_name: string; health1_id: string; centre_name: string; assigned_name: string | null; last_message_at: string; last_preview: string | null; unread_count: number; is_training: boolean; opted_out: boolean };
type Numbers = { open: number; mine: number; unassigned: number; unread: number };

/** WhatsApp chats: the ones waiting for a reply first. */
export default async function InboxPage({ searchParams }: { searchParams: { view?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('inbox.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const view: View = VIEWS.find(([k]) => k === searchParams.view)?.[0] ?? 'mine';
  let list = crm.from('conversation_live').select('id, full_name, health1_id, centre_name, assigned_name, last_message_at, last_preview, unread_count, is_training, opted_out', { count: 'exact' })
    .eq('status', view === 'closed' ? 'closed' : 'open').order('unread_count', { ascending: false }).order('last_message_at', { ascending: false }).order('id').range(from, to);
  if (view === 'mine') list = list.eq('assigned_staff_id', profile.staff_id);
  if (view === 'unassigned') list = list.is('assigned_staff_id', null);
  if (centre) list = list.eq('centre_id', centre);
  if (q) list = list.or(anyHas(['full_name', 'health1_id', 'last_preview'], q));
  const [found, numbers] = await Promise.all([list, crm.rpc('inbox_numbers', { p_centre: centre }), crm.rpc('log_read', { p_table: 'conversation', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const n = (numbers.data ?? { open: 0, mine: 0, unassigned: 0, unread: 0 }) as Numbers; const at = (x: { view?: View; page?: number }) => addressOf('/inbox', { view: (x.view ?? view) === 'mine' ? null : x.view ?? view, q, page: x.page });
  return (
    <div>
      <AutoRefresh seconds={15} />
      <ListHead title="WhatsApp" note={<><span data-keep-words>{n.unread.toLocaleString('en-IN')}</span> <span>{n.unread === 1 ? 'chat waits for a reply' : 'chats wait for a reply'}</span></>} />
      <Bar>
        <Seg label="Chats" current={view} items={VIEWS.map(([key, label]) => ({ key, label, href: at({ view: key }), n: key === 'closed' ? undefined : n[key], late: key === 'unassigned' }))} />
        <Find path="/inbox" q={q} label="Name, Health1 ID or words" keep={{ view: view === 'mine' ? null : view }} />
      </Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={(found.data ?? []) as Row[]} href={(r) => `/inbox/${r.id}`} none={q ? 'No chat fits.' : view === 'mine' ? 'You have no open chats.' : 'No chats here.'} way={!q && view === 'mine' && n.unassigned > 0 ? <Link href={at({ view: 'unassigned' })} className={btn('main', 'md')}><span>Nobody has it</span> <span data-keep-words>({n.unassigned.toLocaleString('en-IN')})</span></Link> : null} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> },
          { key: 'm', label: 'Last message', cell: (r) => <span className={r.unread_count > 0 ? 'font-semibold' : 'text-slate-700'}><span className="line-clamp-2 break-words" data-keep-words>{r.last_preview ?? '–'}</span>{r.is_training || r.opted_out ? <span className="mt-0.5 flex flex-wrap gap-1">{r.is_training ? <Chip>Practice</Chip> : null}{r.opted_out ? <Chip>No promotional messages</Chip> : null}</span> : null}</span> },
          { key: 'n', label: 'New', right: true, cell: (r) => (r.unread_count > 0 ? <span className="inline-block min-w-[1.4rem] rounded-full bg-red-600 px-1.5 text-center text-xs font-semibold leading-5 text-white">{r.unread_count}</span> : '–') },
          { key: 'w', label: 'When', right: true, cell: (r) => <span data-keep-words>{clock(r.last_message_at)}<span className="block text-xs text-slate-500">{dayWord(r.last_message_at)}</span></span> },
          { key: 'a', label: 'With', cell: (r) => <span>{r.assigned_name ? <span data-keep-words>{plain(r.assigned_name)}</span> : <span className="font-medium text-amber-800">Nobody yet</span>}{centre ? null : <span className="block text-xs text-slate-500" data-keep-words>{place(r.centre_name)}</span>}</span> },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
