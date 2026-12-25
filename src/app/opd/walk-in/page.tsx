import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { WalkInForm } from '../OpdForms';

/** A patient who came without an appointment: register, ask why they chose Health1, give a token. */
export default async function WalkInPage({ searchParams }: { searchParams: { centre?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const allowed = permissions.has('opd.manage');
  const crm = createClient().schema('crm');
  const { data: centreRows } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = ((centreRows ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  const wanted = searchParams.centre ?? role?.centre_id ?? profile.home_centre_id ?? '';
  const centreId = centres.find((c) => c.value === wanted)?.value ?? centres[0]?.value ?? '';
  const [doctors, reasons] = allowed && centreId
    ? await Promise.all([
        crm.from('consultant').select('id, full_name, speciality:speciality_id(name)').eq('centre_id', centreId).eq('active', true).is('deleted_at', null).order('full_name').limit(500),
        crm.from('choice_reason').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
      ])
    : [{ data: [] }, { data: [] }];
  const doctorOptions = ((doctors.data ?? []) as unknown as { id: string; full_name: string; speciality: { name: string } | null }[])
    .map((d) => ({ value: d.id, label: `${d.full_name}${d.speciality ? ` (${d.speciality.name})` : ''}` }));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/opd" className="text-sm font-medium text-brand">‹ OPD today</Link>
      <h1 className="mt-2 page-title">Walk-in</h1>
      {!allowed ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot check in patients. Ask the front desk.</p>
      ) : (
        <>
          {centres.length > 1 ? (
            <form className="mt-3 flex flex-wrap items-end gap-2">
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
          ) : (
            <WalkInForm centres={centres} centreId={centreId} doctors={doctorOptions}
              reasons={((reasons.data ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name }))} />
          )}
        </>
      )}
    </StaffShell>
  );
}
