import { notFound, redirect } from 'next/navigation';
import { Cells, Changes, Compare, Doctors, Trends } from '@/components/hq/Cockpit';
import { ListHead } from '@/components/hq/List';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { Failed } from '@/components/line/Slip';
import { doctorCols, type CockpitData, type GridRow } from '@/lib/cockpit';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place } from '@/lib/line';
import { todayIST } from '@/lib/appointments';
import { addressOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** How each hospital and each doctor did in the days chosen, against the same number of days before. A doctor sees their own numbers. */
export default async function CockpitPage({ searchParams: s }: { searchParams: { days?: string; from?: string; to?: string; sort?: string; up?: string } }) {
  const { role, permissions } = await requireStaff(); const crm = createClient().schema('crm'); const today = todayIST(); const period = readPeriod(s, today);
  if (!permissions.has('cockpit.view')) {
    const { data } = await crm.rpc('consultant_grid', { p_from: today, p_to: today, p_centre: null, p_speciality: null, p_consultant: null }); const me = ((data ?? []) as { consultant_id: string }[])[0];
    if (me) redirect(`/cockpit/consultants/${me.consultant_id}`); notFound();
  }
  const centre = role?.centre_id ?? getFilters().centre ?? null;
  const [got, grid] = await Promise.all([crm.rpc('cockpit', { p: { from: period.from, to: period.to, centre } }), crm.rpc('consultant_grid', { p_from: period.from, p_to: period.to, p_centre: centre, p_speciality: null, p_consultant: null })]);
  const d = got.data as CockpitData | null; const many = (d?.hospitals.length ?? 0) > 1; const parts = periodParts(period);
  const sort = s.sort === 'name' || doctorCols({}).some((c) => c.key === s.sort) ? (s.sort as string) : 'opd'; const up = s.up === '1';
  if (got.error || !d || d.hospitals.length === 0) return <div><ListHead title="Cockpit" /><div className="mt-3"><Failed /></div></div>;
  return (
    <div>
      <ListHead title="Cockpit" note={<span data-keep-words>{many ? <span data-words>All hospitals</span> : place(d.hospitals[0].name)}, {dayMonth(d.from)} – {dayMonth(d.to)} <span data-words>against</span> {dayMonth(d.before_from)} – {dayMonth(d.before_to)}</span>}><PeriodBar path="/cockpit" period={period} today={today} /></ListHead>
      <Changes d={d} days={parts} />
      <Trends d={d} days={parts} />
      {many ? <Compare d={d} /> : <Cells d={d} days={parts} />}
      <Doctors days={parts} rows={(grid.data ?? []) as GridRow[]} sort={sort} up={up} network={many} most={many ? 15 : 60} all={addressOf('/cockpit/consultants', { ...parts, sort, up: up && '1' })} by={(k, u) => addressOf('/cockpit', { ...parts, sort: k, up: u && '1' })} page={(id) => addressOf(`/cockpit/consultants/${id}`, parts)} />
    </div>
  );
}
