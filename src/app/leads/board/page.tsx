import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration, initials } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Board, type BoardColumn } from '@/components/shared/Board';
import { loadLeads } from '../lead-query';

/** Lead board: open leads as cards under their stage. ?wall=1 hides names for a wall screen. */
export default async function LeadBoardPage({ searchParams }: { searchParams: { wall?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const wall = searchParams.wall === '1';
  const canView = permissions.has('lead.view');
  const crm = createClient().schema('crm');
  const [{ rows }, { data: stageRows }] = await Promise.all([
    canView ? loadLeads({ view: 'open', staffId: profile.staff_id, filters: getFilters(), limit: 500 }) : Promise.resolve({ rows: [], failed: false }),
    crm.from('stage').select('code, name, display_order, is_end, journey:journey_definition_id!inner(code)').eq('journey.code', 'LEAD').is('deleted_at', null).order('display_order'),
  ]);
  const stages = ((stageRows ?? []) as unknown as { code: string; name: string; is_end: boolean }[]).filter((s) => !s.is_end);
  const now = Date.now();
  const columns: BoardColumn[] = stages.map((s) => ({
    id: s.code,
    title: s.name,
    cards: rows.filter((l) => l.stage_code === s.code).map((l) => ({
      id: l.id,
      title: wall ? initials(l.full_name) : l.full_name,
      line: [wall ? null : l.source_name, `${formatDuration((now - new Date(l.created_at).getTime()) / 1000)} old`, `score ${l.score}`].filter(Boolean).join(' · '),
      href: wall ? undefined : `/leads/${l.id}`,
      colour: l.colour,
      badge: l.next_task ?? undefined,
    })),
  }));

  const body = (
    <>
      <AutoRefresh seconds={5} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Lead board</h1>
        <span className="text-sm text-slate-600">{rows.length} open</span>
        <Link href={wall ? '/leads/board' : '/leads/board?wall=1'} className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">
          {wall ? 'Leave wall view' : 'Wall screen view'}
        </Link>
        {!wall ? <Link href="/leads" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">List</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include leads.</p>
      ) : (
        <>
          {!wall ? <div className="mt-3"><FilterBar fields={['centre', 'speciality', 'source', 'from', 'to']} path="/leads/board" /></div> : null}
          <div className="mt-4"><Board columns={columns} empty="Nobody here" /></div>
          {wall ? <p className="mt-3 text-xs text-slate-500">Names are hidden on this view. It refreshes every 5 seconds.</p> : null}
        </>
      )}
    </>
  );
  if (wall) return <div className="min-h-screen bg-slate-50 p-4">{body}</div>;
  return <StaffShell profile={profile} activeRole={role}>{body}</StaffShell>;
}
