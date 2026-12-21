import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateTimeIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { RoundsBoard, type RoundPatient } from './RoundsBoard';

type Row = { id: string; centre_id: string; full_name: string; bed_code: string | null; ward_name: string | null };

/** Bedside rounds for every in-patient on one screen. The last copy of this screen opens even with no network. */
export default async function RoundsPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('stay.service');
  const filters = getFilters();
  const centre = filters.centre ?? role?.centre_id ?? null;
  let patients: RoundPatient[] = [];
  if (can) {
    const crm = createClient().schema('crm');
    let q = crm.from('inpatient_live').select('id, centre_id, full_name, bed_code, ward_name').order('ward_order').order('ward_name').order('bed_code').limit(1000);
    if (centre) q = q.eq('centre_id', centre);
    const { data } = await q;
    const rows = (data ?? []) as Row[];
    const done = new Set<string>();
    if (rows.length > 0) {
      const { data: ex } = await crm.from('stay_experience_live').select('admission_id, round_done_today').in('admission_id', rows.map((r) => r.id));
      for (const e of (ex ?? []) as { admission_id: string; round_done_today: boolean }[]) if (e.round_done_today) done.add(e.admission_id);
      await crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id });
    }
    patients = rows.map((r) => ({ id: r.id, name: r.full_name, bed: r.bed_code, ward: r.ward_name, doneToday: done.has(r.id) }));
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="text-xl font-semibold">Bedside rounds</h1>
      {!can ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include bedside rounds.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-slate-600">Tap a patient, give the five ratings, save. Open this screen once at the start of the shift; after that it works even where there is no network.</p>
          <div className="mt-3"><FilterBar fields={['centre']} path="/rounds" /></div>
          <RoundsBoard patients={patients} staffId={profile.staff_id} loadedAt={formatDateTimeIST(new Date().toISOString())} />
        </>
      )}
    </StaffShell>
  );
}
