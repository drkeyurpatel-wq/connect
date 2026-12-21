import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration } from '@/lib/format';
import { BED_STATUS, BED_STATUS_ORDER, PAYER_LABEL } from '@/lib/beds';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

type Bed = {
  id: string; centre_id: string; ward_id: string; ward_name: string; ward_kind: string; floor: string | null; ward_order: number; code: string; room_type: string;
  status: string; status_note: string | null; display_order: number; full_name: string | null; consultant_name: string | null; payer_type: string | null;
  day_of_stay: number | null; expected_discharge_on: string | null; ward_accepted_at: string | null; reserved_for_name: string | null;
  reserved_for_date: string | null; cleaning_seconds: number | null;
};

/** The live bed board: every bed by ward, what state it is in and who is in it. */
export default async function BedsPage({ searchParams }: { searchParams: { status?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('bed.view');
  const filters = getFilters();
  const centre = filters.centre ?? role?.centre_id ?? profile.home_centre_id ?? null;
  const only = searchParams.status && BED_STATUS[searchParams.status] ? searchParams.status : null;
  let beds: Bed[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('bed_live')
      .select('id, centre_id, ward_id, ward_name, ward_kind, floor, ward_order, code, room_type, status, status_note, display_order, full_name, consultant_name, payer_type, day_of_stay, expected_discharge_on, ward_accepted_at, reserved_for_name, reserved_for_date, cleaning_seconds')
      .order('ward_order').order('ward_name').order('display_order').order('code').limit(2000);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    const { data } = await q;
    beds = (data ?? []) as Bed[];
    if (beds.some((b) => b.full_name)) {
      await crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre });
    }
  }
  const counts = Object.fromEntries(BED_STATUS_ORDER.map((s) => [s, beds.filter((b) => b.status === s).length]));
  const shown = only ? beds.filter((b) => b.status === only) : beds;
  const wards = Array.from(new Map(shown.map((b) => [b.ward_id, b])).values());

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={5} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Beds</h1>
        {canView ? <Link href="/beds/forecast" className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Next 7 days</Link> : null}
        {canView && centre ? <Link href={`/beds/wall?centre=${centre}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Wall screen</Link> : null}
        {canView ? <Link href="/admissions" className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Arrivals</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the bed board.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/beds" /></div>
          <ul className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {BED_STATUS_ORDER.map((s) => (
              <li key={s}>
                <Link href={only === s ? '/beds' : `/beds?status=${s}`}
                  className={`block rounded-xl border p-3 ${BED_STATUS[s].box} ${only === s ? 'ring-2 ring-brand' : ''}`}>
                  <span className="block text-2xl font-semibold">{counts[s]}</span>
                  <span className="block text-sm">{BED_STATUS[s].label}</span>
                </Link>
              </li>
            ))}
          </ul>
          {only ? <p className="mt-3 text-sm">Showing only: <span className="font-semibold">{BED_STATUS[only].label}</span>. <Link href="/beds" className="font-medium text-brand">Show all beds</Link></p> : null}
          {beds.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No beds are set up{filters.centre ? ' at this centre' : ''} yet. An admin adds wards and beds in Settings.</p>
          ) : shown.length === 0 ? (
            <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No bed is in this state right now.</p>
          ) : wards.map((w) => {
            const mine = shown.filter((b) => b.ward_id === w.ward_id);
            return (
              <section key={w.ward_id} className="mt-5">
                <h2 className="text-base font-semibold">{w.ward_name}{w.floor ? ` · ${w.floor}` : ''} <span className="font-normal text-slate-600">({mine.length})</span></h2>
                <ul className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {mine.map((b) => {
                    const st = BED_STATUS[b.status];
                    const lateClean = b.status === 'cleaning' && (b.cleaning_seconds ?? 0) > 1800;
                    return (
                      <li key={b.id}>
                        <Link href={`/beds/${b.id}`} className={`block min-h-24 rounded-xl border p-3 ${st.box}`}>
                          <span className="flex items-center gap-2">
                            <span className={`h-3 w-3 shrink-0 rounded-full ${st.dot}`} aria-hidden />
                            <span className="text-lg font-semibold">{b.code}</span>
                            <span className="ml-auto text-sm">{st.label}</span>
                          </span>
                          {b.status === 'occupied' ? (
                            <>
                              <span className="mt-1 block break-words text-base font-medium">{b.full_name ?? 'Patient'}</span>
                              <span className="block text-sm text-slate-700">{b.consultant_name}{b.payer_type ? ` · ${PAYER_LABEL[b.payer_type] ?? b.payer_type}` : ''}</span>
                              <span className="block text-sm text-slate-700">Day {b.day_of_stay ?? 1}{b.ward_accepted_at ? '' : ' · ward to receive'}</span>
                            </>
                          ) : b.status === 'reserved' ? (
                            <span className="mt-1 block break-words text-sm text-slate-700">For {b.reserved_for_name ?? 'a planned admission'}</span>
                          ) : b.status === 'cleaning' ? (
                            <span className={`mt-1 block text-sm ${lateClean ? 'font-semibold text-red-800' : 'text-slate-700'}`}>{formatDuration(b.cleaning_seconds ?? 0)}{lateClean ? ' · late' : ''}</span>
                          ) : b.status_note ? (
                            <span className="mt-1 block break-words text-sm text-slate-700">{b.status_note}</span>
                          ) : (
                            <span className="mt-1 block text-sm text-slate-700">{b.room_type}</span>
                          )}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
        </>
      )}
    </StaffShell>
  );
}
