import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Bar, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { btn, Chip, type Tone } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth, daysFrom } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { plain } from '@/lib/line';
import { OPINION_STATUS } from '@/lib/opinion';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; ref: string; full_name: string; health1_id: string; speciality_name: string | null; consultant_name: string | null; status: string; decision: string | null; question: string; created_at: string };
const TABS = [['open', 'Open'], ['comes', 'Comes to us'], ['no', 'Does not want it'], ['told', 'Only told'], ['cancelled', 'Cancelled']] as const;
const OPEN = ['received', 'with_doctor', 'opinion_given']; const TONE: Record<string, Tone> = { received: 'warn', with_doctor: 'none', opinion_given: 'good' };

/** Requests for a second opinion: open ones first, the oldest on top, so none waits unseen. */
export default async function OpinionsPage({ searchParams }: { searchParams: { show?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('opinion.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const show = TABS.find(([k]) => k === searchParams.show)?.[0] ?? 'open'; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const crm = createClient().schema('crm');
  let list = crm.from('second_opinion_live').select('id, ref, full_name, health1_id, speciality_name, consultant_name, status, decision, question, created_at', { count: 'exact' }).order('created_at', { ascending: show === 'open' }).order('id').range(from, to);
  list = show === 'open' ? list.or(`status.in.(${OPEN.join(',')}),and(status.eq.shared,decision.eq.thinking)`) : show === 'cancelled' ? list.eq('status', 'cancelled') : show === 'told' ? list.eq('status', 'shared').is('decision', null) : list.eq('status', 'shared').eq('decision', show); if (centre) list = list.eq('centre_id', centre); if (q) list = list.or(anyHas(['full_name', 'health1_id', 'ref', 'consultant_name', 'question'], q));
  const [found] = await Promise.all([list, crm.rpc('log_read', { p_table: 'second_opinion', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]); const at = (x: { show?: string; page?: number }) => addressOf('/opinions', { show: (x.show ?? show) === 'open' ? null : x.show ?? show, q: x.show ? null : q, page: x.page });
  return (
    <div>
      <ListHead title="Second opinions" note={<><span data-keep-words>{(found.count ?? 0).toLocaleString('en-IN')}</span> <span>{show === 'open' ? 'open' : 'found'}</span></>}>
        {permissions.has('opinion.manage') ? <Link href="/opinions/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>New request</span></Link> : null}
      </ListHead>
      <Bar><Seg label="Second opinions" current={show} items={TABS.map(([key, label]) => ({ key, label, href: at({ show: key }) }))} /><Find path="/opinions" q={q} label="Patient, doctor or words" keep={{ show: show === 'open' ? null : show }} /></Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={(found.data ?? []) as Row[]} href={(r) => `/opinions/${r.id}`} none={q ? 'No request fits.' : show === 'open' ? 'No request is open.' : 'Nothing here yet.'} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> },
          { key: 'q', label: 'The question', cell: (r) => <span className="line-clamp-2 break-words" data-keep-words>{r.question}</span> },
          { key: 'd', label: 'Doctor', cell: (r) => <span>{r.consultant_name ? <span data-keep-words>{plain(r.consultant_name)}</span> : <span className="font-medium text-amber-800">Nobody yet</span>}<span className="block text-xs text-slate-500">{r.speciality_name}</span></span> },
          { key: 's', label: 'State', cell: (r) => <Chip tone={r.decision === 'thinking' ? 'warn' : r.decision === 'comes' ? 'good' : TONE[r.status] ?? 'none'}>{r.decision === 'thinking' ? 'Told, still thinking' : r.decision === 'comes' ? 'Comes to us' : r.decision === 'no' ? 'Does not want it' : OPINION_STATUS[r.status]?.label ?? r.status}</Chip> },
          { key: 't', label: 'Asked', right: true, cell: (r) => <span className={OPEN.includes(r.status) && daysFrom(r.created_at) < -2 ? 'font-semibold text-red-700' : ''} data-keep-words>{dayMonth(r.created_at)}<span className="block text-xs font-normal text-slate-500">{r.ref}</span></span> },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
