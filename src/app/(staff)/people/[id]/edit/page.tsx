import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { AliveLine, DiedLine } from '@/components/hq/Died';
import { formatDateIST } from '@/lib/format';
import { DetailsForm, MobileForm } from '../PersonForms';

/** Change a patient's details or main mobile number. */
export default async function PersonEdit({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!/^[0-9a-f-]{36}$/i.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('person').select('id, centre_id, health1_id, full_name, date_of_birth, dob_estimated, gender, city, area, pincode, preferred_language, mobile_masked, died_on, merged_into_id, deleted_at').eq('id', params.id).maybeSingle();
  const p = data as (Record<string, string | null> & { id: string; centre_id: string }) | null; const guess = Boolean((data as { dob_estimated?: boolean } | null)?.dob_estimated);
  if (!p || p.deleted_at || p.merged_into_id) notFound();
  await crm.rpc('log_read', { p_table: 'person', p_row_id: p.id, p_person_id: p.id, p_centre_id: p.centre_id });
  const current = Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === 'string' ? v : '']));
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/people/${p.id}`} className="text-sm font-medium text-brand">‹ {p.full_name}</Link>
      <h1 className="mt-2 page-title">Change details</h1>
      <p className="text-sm text-slate-600">{p.health1_id}. The Health1 ID never changes.</p>
      {!permissions.has('person.edit') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change patient records. Ask the front desk or your supervisor.</p>
      ) : (
        <>
          <section className="mt-4 card p-4"><DetailsForm personId={p.id} current={guess ? { ...current, date_of_birth: '' } : current} estimated={guess ? current.date_of_birth : undefined} today={todayIST()} /></section>
          <section className="mt-4 card p-4">
            <h2 className="text-base font-semibold">Mobile number</h2>
            <p className="mt-1 text-sm text-slate-700">Now: {p.mobile_masked ?? 'not on record'}. The old number stays on the record as a second number.</p>
            <div className="mt-3"><MobileForm personId={p.id} /></div>
          </section>
          <section className="mt-4 card p-4">
            {p.died_on ? <><h2 className="text-base font-semibold"><span>Died on</span> <span data-keep-words>{formatDateIST(p.died_on)}</span></h2><p className="mb-3 mt-1 text-sm text-slate-700">Nobody calls or books for this patient any more.</p>{permissions.has('person.merge') ? <AliveLine person={p.id} /> : <p className="text-sm text-slate-600">Is this wrong? A manager can correct it here.</p>}</> : <><h2 className="text-base font-semibold">Has the family told you that the patient has died?</h2><DiedLine person={p.id} /></>}
          </section>
        </>
      )}
    </StaffShell>
  );
}
