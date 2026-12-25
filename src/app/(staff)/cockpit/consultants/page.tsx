import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { readDay, todayIST } from '@/lib/appointments';
import { SORTS, type GridRow } from '@/lib/cockpit';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { ConsultantBlocks, DayRange } from '../Parts';

/** Every consultant with today's work and the numbers for the days chosen. */
export default async function ConsultantGrid({ searchParams }: { searchParams: { from?: string; to?: string; sort?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const filters = getFilters();
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : `${to.slice(0, 8)}01`;
  const sort = searchParams.sort && searchParams.sort in SORTS ? searchParams.sort : 'name';
  const { data } = await createClient().schema('crm').rpc('consultant_grid', { p_from: from, p_to: to, p_centre: filters.centre ?? null, p_speciality: filters.speciality ?? null, p_consultant: null });
  const key = SORTS[sort].value;
  const rows = ((data ?? []) as GridRow[]).sort((a, b) => { const x = key(a); const y = key(b); return typeof x === 'string' ? x.localeCompare(String(y)) : x - Number(y); });
  return (
    <StaffShell profile={profile} activeRole={role}>
      {permissions.has('cockpit.view') ? <Link href={`/cockpit?from=${from}&to=${to}`} className="text-sm font-medium text-brand">‹ Cockpit</Link> : null}
      <h1 className="mt-2 page-title">Consultants</h1>
      <div className="mt-3"><FilterBar fields={['centre', 'speciality']} path="/cockpit/consultants" /></div>
      <DayRange from={from} to={to} today={today}>
        <label className="block"><span className="mb-1 block text-sm font-medium">Order by</span>
          <select name="sort" defaultValue={sort} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm">{Object.entries(SORTS).filter(([k]) => k !== 'open_value' || rows.some((r) => r.open_estimate_paise !== null)).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}</select>
        </label>
      </DayRange>
      <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)} · {rows.length} {rows.length === 1 ? 'consultant' : 'consultants'}. Tap any teal number to see the patients behind it.</p>
      {rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">No consultants to show. Doctors are added under Settings.</p> : (
        <ul className="mt-4 space-y-3">
          {rows.map((r) => (
            <li key={r.consultant_id} className="card p-4">
              <Link href={`/cockpit/consultants/${r.consultant_id}?from=${from}&to=${to}`} className="block break-words text-lg font-semibold text-brand underline">{r.consultant_name}</Link>
              <p className="text-sm text-slate-600">{r.speciality_name} · {r.centre_name}{r.is_visiting ? ' · visiting' : ''}</p>
              <ConsultantBlocks r={r} />
            </li>
          ))}
        </ul>
      )}
    </StaffShell>
  );
}
