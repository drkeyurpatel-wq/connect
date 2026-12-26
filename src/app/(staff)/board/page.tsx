import { MonitorPlay } from 'lucide-react';
import { notFound } from 'next/navigation';
import { ListHead } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { btn, Panel, type Tone } from '@/components/hq/ui';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Board, type BoardColumn } from '@/components/shared/Board';
import Link from '@/components/shared/Link';
import { span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { initials } from '@/lib/format';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Journey = { id: string; name: string }; type Stage = { id: string; name: string; is_end: boolean };
type Row = { id: string; person_id: string | null; full_name: string | null; health1_id: string | null; stage_entered_at: string; open_tasks: number; colour: 'green' | 'amber' | 'red' | 'none' };
const SHOWN = 50; const TONE: Record<Row['colour'], Tone> = { green: 'good', amber: 'warn', red: 'bad', none: 'none' }; const WORD: Record<Row['colour'], string> = { green: 'on time', amber: 'due soon', red: 'late', none: '' };

/** Every open journey under its stage, for checking the set-up of the stages. ?wall=1 hides the names for a wall screen. */
export default async function BoardPage({ searchParams }: { searchParams: { journey?: string; wall?: string } }) {
  const { profile, role, permissions } = await requireStaff(); if (!permissions.has('journey.manage')) notFound();
  const wall = searchParams.wall === '1'; const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm');
  const { data: journeyRows } = await crm.from('journey_definition').select('id, name').eq('active', true).is('deleted_at', null).order('is_training').order('name');
  const journeys = (journeyRows ?? []) as Journey[]; const current = journeys.find((j) => j.id === searchParams.journey) ?? journeys[0]; let columns: BoardColumn[] = []; let total = 0;
  if (current) {
    // Every column is counted in the database and shows its longest waiting; a hospital has more open journeys than a screen can hold.
    const { data: stageRows } = await crm.from('stage').select('id, name, is_end').eq('journey_definition_id', current.id).is('deleted_at', null).order('display_order'); const now = Date.now();
    columns = await Promise.all(((stageRows ?? []) as Stage[]).filter((s) => !s.is_end).map(async (s) => {
      let query = crm.from('journey_board').select('id, person_id, full_name, health1_id, stage_entered_at, open_tasks, colour', { count: 'exact' }).eq('journey_definition_id', current.id).eq('stage_id', s.id).order('stage_entered_at').limit(SHOWN); if (centre) query = query.eq('centre_id', centre);
      const { data: rows, count } = await query;
      return { id: s.id, title: s.name, count: count ?? 0, cards: ((rows ?? []) as Row[]).map((c) => ({ id: c.id, title: wall ? initials(c.full_name) : plain(c.full_name ?? '') || 'No name', tone: TONE[c.colour], href: wall || !c.person_id ? undefined : `/people/${c.person_id}`,
        line: <><span data-keep-words>{[wall ? null : c.health1_id, span(now - Date.parse(c.stage_entered_at))].filter(Boolean).join(', ')}</span> <span>in this stage</span></>, badge: c.open_tasks > 0 ? `${c.open_tasks} ${c.open_tasks === 1 ? 'task' : 'tasks'} ${WORD[c.colour]}`.trim() : undefined })) };
    }));
    total = columns.reduce((n, c) => n + (c.count ?? 0), 0); if (!wall && total > 0) await crm.rpc('log_read', { p_table: 'journey_instance', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id });
  }
  const to = (j: string | undefined, w: boolean) => `/board?${[j ? `journey=${j}` : '', w ? 'wall=1' : ''].filter(Boolean).join('&')}`;
  return (
    <div className={wall ? 'p-3 md:p-5' : undefined}>
      <AutoRefresh seconds={30} />
      <ListHead title="Journey board" note={current ? <><span data-keep-words>{total.toLocaleString('en-IN')}</span> <span>open</span>{wall ? <>, <span>names are hidden</span></> : null}</> : null}>
        {current ? <Link href={to(current.id, !wall)} className={btn()}><MonitorPlay className="h-4 w-4" aria-hidden /><span>{wall ? 'Leave the wall view' : 'Wall screen'}</span></Link> : null}
      </ListHead>
      {!current ? <Panel className="mt-3"><p className="px-4 py-10 text-center text-head font-semibold">No journeys are set up yet. An app admin adds them in Settings.</p></Panel> : <>
        {!wall && journeys.length > 1 ? <div className="mt-3"><Seg label="Journeys" current={current.id} items={journeys.map((j) => ({ key: j.id, label: j.name, href: to(j.id, false) }))} /></div> : null}
        <div className="mt-3"><Board columns={columns} empty="Nobody here" /></div></>}
    </div>
  );
}
