import { notFound } from 'next/navigation';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Bar, Find, Pager } from '@/components/hq/List';
import { btn, Chip } from '@/components/hq/ui';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { Failed } from '@/components/line/Slip';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { clock, dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { followupSaid } from '@/lib/followups';
import { plain } from '@/lib/line';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; title: string; kind: string; status: string; outcome: string | null; visit_on: string | null; attempts: number; red_flag: boolean; done_at: string | null };

/** What patients at home told us on one day. */
export default async function FollowupsDonePage({ searchParams }: { searchParams: { day?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('followup.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST(); const asked = searchParams.day ? readDay(searchParams.day) : today; const day = asked > today ? today : asked; const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  let list = crm.from('followup_live').select('id, person_id, full_name, health1_id, consultant_name, title, kind, status, outcome, visit_on, attempts, red_flag, done_at', { count: 'exact' }).gte('done_at', `${day}T00:00:00+05:30`).lte('done_at', `${day}T23:59:59+05:30`).order('done_at', { ascending: false }).order('id').range(from, to);
  if (centre) list = list.eq('centre_id', centre); if (q) list = list.or(anyHas(['full_name', 'health1_id', 'consultant_name', 'title'], q));
  const [{ data, error, count }] = await Promise.all([list, crm.rpc('log_read', { p_table: 'followup_task', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const rows = (data ?? []) as Row[]; const at = (x: { day?: string; page?: number }) => addressOf('/followups/done', { day: (x.day ?? day) === today ? null : x.day ?? day, q: x.day ? null : q, page: x.page });
  return (
    <div>
      <SubHead back="Recovery at home" backTo="/followups" title={day === today ? 'Done today' : 'Done'} note={<><span data-keep-words>{(count ?? 0).toLocaleString('en-IN')}</span> <span>closed</span></>}>
        <Link href={at({ day: addDays(day, -1) })} aria-label="Day before" className={btn()}><ChevronLeft className="h-4 w-4" aria-hidden /></Link><span className="min-w-[5rem] text-center text-grid font-semibold" data-keep-words>{day === today ? 'Today' : dayMonth(day)}</span>
        {day < today ? <Link href={at({ day: addDays(day, 1) })} aria-label="Day after" className={btn()}><ChevronRight className="h-4 w-4" aria-hidden /></Link> : null}
      </SubHead>
      <Bar><Find path="/followups/done" q={q} label="Patient or doctor" keep={{ day: day === today ? null : day }} /></Bar>
      {error && page === 0 ? <Failed /> : (
        <Table rows={rows} none={q ? 'Nobody fits.' : day === today ? 'No follow-up was closed today yet.' : 'No follow-up was closed on this day.'} href={(r) => `/followups/${r.id}`} cols={[
          { key: 'p', label: 'Patient', cell: (r) => <PatientCell name={r.full_name} h1={r.health1_id} /> }, { key: 'w', label: 'What', cell: (r) => <span><span>{r.title}</span><span className="block text-xs text-slate-500" data-keep-words>{plain(r.consultant_name)}</span></span> },
          { key: 's', label: 'What the patient said', cell: (r) => <Chip tone={r.red_flag ? 'bad' : r.status === 'missed' ? 'warn' : 'none'}>{r.status === 'missed' ? 'Not reached' : followupSaid(r)}</Chip> }, { key: 't', label: 'Tries', right: true, cell: (r) => r.attempts },
          { key: 'd', label: 'At', right: true, cell: (r) => <span data-keep-words>{r.done_at ? clock(r.done_at) : '–'}</span> },
        ]} />)}
      <Pager page={page} size={SIZE} total={count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
