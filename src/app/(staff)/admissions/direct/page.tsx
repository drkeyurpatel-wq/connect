import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { DirectAdmissionForm } from '../../beds/BedForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Emergency and direct admissions: patient to the bed first, paperwork after. */
export default async function DirectAdmissionPage({ searchParams }: { searchParams: { centre?: string; person?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('admission.manage');
  const crm = createClient().schema('crm');
  const { data: centreRows } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = ((centreRows ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  const wanted = searchParams.centre ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const centreId = centres.find((c) => c.value === wanted)?.value ?? centres[0]?.value ?? '';
  const personId = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const [doctors, beds, person] = allowed && centreId
    ? await Promise.all([
        crm.from('consultant').select('id, full_name, speciality:speciality_id(name)').eq('centre_id', centreId).eq('active', true).is('deleted_at', null).order('full_name').limit(500),
        crm.from('bed_live').select('id, code, ward_name, room_type').eq('centre_id', centreId).eq('status', 'ready').order('ward_order').order('code').limit(1000),
        personId ? crm.from('person').select('id, full_name, health1_id').eq('id', personId).is('deleted_at', null).maybeSingle() : Promise.resolve({ data: null }),
      ])
    : [{ data: [] }, { data: [] }, { data: null }];
  const doctorOptions = ((doctors.data ?? []) as unknown as { id: string; full_name: string; speciality: { name: string } | null }[])
    .map((d) => ({ value: d.id, label: `${d.full_name}${d.speciality ? ` (${d.speciality.name})` : ''}` }));
  const bedOptions = ((beds.data ?? []) as { id: string; code: string; ward_name: string; room_type: string }[])
    .map((b) => ({ value: b.id, label: `${b.code} · ${b.ward_name} · ${b.room_type}` }));
  const p = person.data as { id: string; full_name: string; health1_id: string } | null;
  const keep = personId ? `&person=${personId}` : '';

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/admissions" className="text-sm font-medium text-brand">‹ Arrivals</Link>
      <h1 className="mt-2 page-title">Emergency or direct admission</h1>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot admit patients. Ask the admission desk.</p>
      ) : (
        <>
          {centres.length > 1 ? (
            <form className="mt-3 flex flex-wrap items-end gap-2">
              {personId ? <input type="hidden" name="person" value={personId} /> : null}
              <label className="block">
                <span className="mb-1 block text-sm font-medium">Centre</span>
                <select name="centre" defaultValue={centreId} className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base">
                  {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </label>
              <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Change</button>
            </form>
          ) : null}
          {doctorOptions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No doctor is set up at this centre yet. An admin adds them in Settings, under Consultants.</p>
          ) : bedOptions.length === 0 ? (
            <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">No bed is ready at this centre. Ask the room coordinator to free one, then <Link href={`/admissions/direct?centre=${centreId}${keep}`} className="font-semibold underline">try again</Link>.</p>
          ) : (
            <DirectAdmissionForm key={centreId} centreId={centreId} doctors={doctorOptions} beds={bedOptions} person={p ? { id: p.id, label: `${p.full_name} · ${p.health1_id}` } : null} />
          )}
        </>
      )}
    </StaffShell>
  );
}
