import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Bar, Find, Pager } from '@/components/hq/List';
import { PatientCell, SubHead, Table } from '@/components/hq/Table';
import { Chip, cx } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { clock, dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { addressOf, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Task = { id: string; title: string; due_at: string; escalation_level: number; person_id: string | null; owner_role: { name: string } | null; owner: { full_name: string } | null; person: { full_name: string; health1_id: string } | null; centre: { name: string } | null };
type Desk = { id: string | null; desk: string | null; n: number };
const uuid = /^[0-9a-f-]{36}$/i;

/** Work that is past its time, oldest first: what the "Late tasks" number on the cockpit counts, and which desk has it. */
export default async function LateTasks({ searchParams }: { searchParams: { desk?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('cockpit.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const desk = uuid.test(searchParams.desk ?? '') ? searchParams.desk! : null; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const crm = createClient().schema('crm');
  let list = crm.from('task').select('id, title, due_at, escalation_level, person_id, owner_role:owner_role_id(name), owner:owner_staff_id(full_name), person:person_id(full_name, health1_id), centre:centre_id(name)', { count: 'exact' })
    .eq('status', 'open').is('deleted_at', null).lt('due_at', new Date().toISOString()).order('due_at').order('id').range(from, to);
  if (centre) list = list.eq('centre_id', centre); if (desk) list = list.eq('owner_role_id', desk); if (q) list = list.ilike('title', `%${q.replace(/[%_\\]/g, (c) => `\\${c}`)}%`);
  const [found, byDesk] = await Promise.all([list, crm.rpc('late_by_desk', { p_centre: centre })]); const desks = (byDesk.data ?? []) as Desk[]; const now = Date.now();
  const at = (x: { desk?: string | null; page?: number }) => addressOf('/cockpit/late', { desk: x.desk === undefined ? desk : x.desk, q, page: x.page });
  return (
    <div>
      <SubHead back="Cockpit" backTo="/cockpit" title="Late work" note={<><span data-keep-words>{desks.reduce((n, d) => n + d.n, 0).toLocaleString('en-IN')}</span> <span>{desks.reduce((n, d) => n + d.n, 0) === 1 ? 'step is past its time' : 'steps are past their time, the oldest first'}</span></>} />
      {desks.length > 1 ? <nav aria-label="Desk" className="mt-3 flex flex-wrap gap-1.5 text-grid">{desks.map((d) => { const on = desk === d.id; return <Link key={d.id ?? 'none'} href={at({ desk: on ? null : d.id })} aria-current={on ? 'page' : undefined} className={cx('inline-flex h-10 items-center gap-1.5 rounded-md border px-2.5 md:h-8', on ? 'border-brand bg-teal-50 font-semibold text-teal-900' : 'border-line bg-white hover:border-brand')}><span>{d.desk ?? 'Nobody'}</span> <b className="font-semibold tabular-nums text-red-700">{d.n}</b></Link>; })}</nav> : null}
      <Bar><Find path="/cockpit/late" q={q} label="What has to be done" keep={{ desk }} /></Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={(found.data ?? []) as unknown as Task[]} href={(t) => (t.person_id ? `/people/${t.person_id}` : null)} none={q || desk ? 'Nothing late fits.' : 'Nothing is late.'} cols={[
          { key: 'w', label: 'What has to be done', cell: (t) => <span className="block font-semibold">{t.title}</span> },
          { key: 'p', label: 'Patient', cell: (t) => (t.person ? <PatientCell name={t.person.full_name} h1={t.person.health1_id} /> : '–') },
          { key: 'l', label: 'Late by', right: true, cell: (t) => <span className="font-semibold text-red-700"><span data-keep-words>{span(now - Date.parse(t.due_at))}</span><span className="block text-xs font-normal text-slate-500" data-keep-words>{dayMonth(t.due_at)}, {clock(t.due_at)}</span></span> },
          { key: 'd', label: 'With', cell: (t) => <span>{t.owner ? <span data-keep-words>{plain(t.owner.full_name)}</span> : <span className="font-medium text-amber-800">Nobody yet</span>}<span className="block text-xs text-slate-500"><span>{t.owner_role?.name ?? ''}</span>{centre || !t.centre ? null : <span data-keep-words>, {place(t.centre.name)}</span>}</span></span> },
          { key: 'u', label: 'Sent up', right: true, cell: (t) => (t.escalation_level > 0 ? <Chip tone="bad"><span data-keep-words>{t.escalation_level}</span> <span>{t.escalation_level === 1 ? 'level' : 'levels'}</span></Chip> : '–') },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
