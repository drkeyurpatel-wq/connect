import { notFound } from 'next/navigation';
import { Back } from '@/components/line/HeadSlip';
import { PageHead } from '@/components/line/PageHead';
import { clock } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { RoundsBoard, type RoundPatient } from './RoundsBoard';

type Row = { id: string; full_name: string; bed_code: string | null; ward_name: string | null };
const HOW = ['Go from bed to bed and ask five short questions.', 'Tap "Ask", give the marks, save. A low mark is shown to the ward at once.', 'It works without a network. Open this page once at the start of the shift.'];

/** Bedside round for every patient in bed, on one screen. The last copy of this screen opens even without a network. */
export default async function RoundsPage() {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('stay.service')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm');
  let q = crm.from('inpatient_live').select('id, full_name, bed_code, ward_name').order('ward_order').order('ward_name').order('bed_code').limit(1000); let e = crm.from('stay_experience_live').select('admission_id').eq('round_done_today', true).limit(1000);
  if (centre) { q = q.eq('centre_id', centre); e = e.eq('centre_id', centre); }
  const [{ data }, { data: ex }] = await Promise.all([q, e, crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const done = new Set(((ex ?? []) as { admission_id: string }[]).map((x) => x.admission_id));
  const patients: RoundPatient[] = ((data ?? []) as Row[]).map((r) => ({ id: r.id, name: r.full_name, bed: r.bed_code, ward: r.ward_name, doneToday: done.has(r.id) }));
  return (
    <div>
      <Back href="/inpatients">Patients in bed</Back>
      <PageHead title="Bedside round" how={{ id: 'round', steps: HOW }} />
      <RoundsBoard patients={patients} staffId={profile.staff_id} loadedAt={clock(Date.now())} />
    </div>
  );
}
