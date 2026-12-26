import { notFound } from 'next/navigation';
import { Doctors } from '@/components/hq/Cockpit';
import { Bar, Find } from '@/components/hq/List';
import { PeriodBar } from '@/components/hq/PeriodBar';
import { Seg } from '@/components/hq/Seg';
import { SubHead } from '@/components/hq/Table';
import { Failed } from '@/components/line/Slip';
import { doctorCols, type GridRow } from '@/lib/cockpit';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { todayIST } from '@/lib/appointments';
import { addressOf, textOf } from '@/lib/paged';
import { periodParts, readPeriod } from '@/lib/period';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

/** Every doctor in one table: what they saw, advised and admitted, how their patients went home and what they said. */
export default async function DoctorsPage({ searchParams: s }: { searchParams: { days?: string; from?: string; to?: string; sort?: string; up?: string; q?: string; speciality?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('cockpit.view')) notFound();
  const today = todayIST(); const period = readPeriod(s, today); const centre = role?.centre_id ?? getFilters().centre ?? null; const q = textOf(s.q).toLowerCase();
  const { data, error } = await createClient().schema('crm').rpc('consultant_grid', { p_from: period.from, p_to: period.to, p_centre: centre, p_speciality: null, p_consultant: null });
  const all = (data ?? []) as GridRow[]; const names = Array.from(new Set(all.map((r) => r.speciality_name))).sort((a, b) => a.localeCompare(b)); const speciality = names.includes(s.speciality ?? '') ? s.speciality! : null;
  const rows = all.filter((r) => (!speciality || r.speciality_name === speciality) && (!q || r.consultant_name.toLowerCase().includes(q))); const parts = periodParts(period);
  const sort = s.sort === 'name' || doctorCols({}).some((c) => c.key === s.sort) ? (s.sort as string) : 'opd'; const up = s.up === '1'; const keep = { ...parts, sort, up: up ? '1' : null, speciality, q: q || null };
  return (
    <div>
      <SubHead back="Cockpit" backTo={addressOf('/cockpit', parts)} title="Doctors" note={<span data-keep-words>{rows.length} <span data-words>doctors</span>, {dayMonth(period.from)} – {dayMonth(period.to)}</span>}><PeriodBar path="/cockpit/consultants" period={period} today={today} keep={{ sort, up: up ? '1' : null, speciality, q: q || null }} /></SubHead>
      <Bar>{names.length > 1 ? <div className="min-w-0 max-w-full overflow-hidden"><Seg label="Speciality" current={speciality ?? ''} items={[{ key: '', label: 'Every speciality', href: addressOf('/cockpit/consultants', { ...keep, speciality: null }) }, ...names.map((x) => ({ key: x, label: x, href: addressOf('/cockpit/consultants', { ...keep, speciality: x }) }))]} /></div> : null}<Find path="/cockpit/consultants" q={s.q ? textOf(s.q) : ''} label="Name of the doctor" keep={{ ...parts, sort, up: up ? '1' : null, speciality }} /></Bar>
      {error ? <div className="mt-3"><Failed /></div> : <Doctors days={parts} rows={rows} sort={sort} up={up} network={!centre} by={(k, u) => addressOf('/cockpit/consultants', { ...keep, sort: k, up: u && '1' })} page={(id) => addressOf(`/cockpit/consultants/${id}`, parts)} />}
    </div>
  );
}
