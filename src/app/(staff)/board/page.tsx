import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration, initials } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Board, type BoardColumn } from '@/components/shared/Board';

type Journey = { id: string; name: string; is_training: boolean };
type Stage = { id: string; name: string; display_order: number; is_end: boolean };
type Row = {
  id: string; stage_id: string; person_id: string | null; full_name: string | null; health1_id: string | null;
  stage_entered_at: string; started_at: string; open_tasks: number; colour: 'green' | 'amber' | 'red' | 'none';
};

const SHOWN = 50;
const WAITING: Record<Row['colour'], string> = { green: 'on time', amber: 'due soon', red: 'late', none: '' };

/** Board: every open journey as a card under its stage. ?wall=1 is the wall-screen view with names masked. */
export default async function BoardPage({ searchParams }: { searchParams: { journey?: string; wall?: string } }) {
  const { profile, role } = await requireStaff();
  const wall = searchParams.wall === '1';
  const filters = getFilters(); const centre = role?.centre_id ?? filters.centre ?? null;
  const crm = createClient().schema('crm');

  const { data: journeyRows } = await crm.from('journey_definition').select('id, name, is_training').eq('active', true).is('deleted_at', null).order('name');
  const journeys = (journeyRows ?? []) as Journey[];
  const current = journeys.find((j) => j.id === searchParams.journey) ?? journeys[0];

  let columns: BoardColumn[] = [];
  let total = 0;
  if (current) {
    // Every column is counted in the database and shows its longest waiting; a hospital has more open journeys than a screen can hold.
    const { data: stageRows } = await crm.from('stage').select('id, name, display_order, is_end').eq('journey_definition_id', current.id).is('deleted_at', null).order('display_order');
    const now = Date.now();
    columns = await Promise.all(((stageRows ?? []) as Stage[]).filter((s) => !s.is_end).map(async (s) => {
      let query = crm.from('journey_board').select('id, stage_id, person_id, full_name, health1_id, stage_entered_at, started_at, open_tasks, colour', { count: 'exact' })
        .eq('journey_definition_id', current.id).eq('stage_id', s.id).order('stage_entered_at').limit(SHOWN);
      if (centre) query = query.eq('centre_id', centre);
      if (filters.from) query = query.gte('started_at', `${filters.from}T00:00:00+05:30`);
      if (filters.to) query = query.lte('started_at', `${filters.to}T23:59:59+05:30`);
      const { data: rows, count } = await query;
      return {
        id: s.id, title: s.name, count: count ?? 0,
        cards: ((rows ?? []) as Row[]).map((c) => ({
          id: c.id,
          title: wall ? initials(c.full_name) : c.full_name ?? 'No name',
          line: `${wall ? '' : `${c.health1_id ?? ''} · `}${formatDuration((now - new Date(c.stage_entered_at).getTime()) / 1000)} in this stage`,
          href: wall || !c.person_id ? undefined : `/people/${c.person_id}`,
          colour: c.colour,
          badge: c.open_tasks > 0 ? `${c.open_tasks} ${c.open_tasks === 1 ? 'task' : 'tasks'} waiting, ${WAITING[c.colour]}` : undefined,
        })),
      };
    }));
    total = columns.reduce((n, c) => n + (c.count ?? 0), 0);
    if (!wall && total > 0) {
      await crm.rpc('log_read', { p_table: 'journey_instance', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
    }
  }

  const body = (
    <>
      <AutoRefresh seconds={30} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">{current ? current.name : 'Board'}</h1>
        {current ? <span className="text-sm text-slate-600">{total.toLocaleString('en-IN')} open</span> : null}
        {current && !wall ? (
          <Link href={`/board?journey=${current.id}&wall=1`} className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">
            Wall screen view
          </Link>
        ) : null}
        {wall ? (
          <Link href={`/board${current ? `?journey=${current.id}` : ''}`} className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">
            Leave wall view
          </Link>
        ) : null}
      </div>

      {!current ? (
        <p className="mt-5 card p-6 text-base text-slate-700">
          No journeys are set up yet. An App admin adds them under Settings.
        </p>
      ) : (
        <>
          {!wall && journeys.length > 1 ? (
            <nav className="mt-3 flex flex-wrap gap-2">
              {journeys.map((j) => (
                <Link key={j.id} href={`/board?journey=${j.id}`}
                  className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${j.id === current.id ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>
                  {j.name}
                </Link>
              ))}
            </nav>
          ) : null}
          {!wall ? <div className="mt-3"><FilterBar fields={['from', 'to']} path="/board" /></div> : null}
          <div className="mt-4"><Board columns={columns} empty="Nobody here" /></div>
          {wall ? <p className="mt-3 text-xs text-slate-500">Names are hidden on this view. It refreshes by itself.</p> : null}
        </>
      )}
    </>
  );

  if (wall) return <div className="min-h-screen p-4">{body}</div>;
  return <StaffShell profile={profile} activeRole={role}>{body}</StaffShell>;
}
