import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { StartLaunchForm } from '../LaunchForms';

/** Start a launch: pick the doctor and the joining day; the steps are planned from it. */
export default async function NewLaunchPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('marketing.manage') || permissions.has('cockpit.view');
  let doctors: { id: string; label: string }[] = [];
  if (can) {
    let q = createClient().schema('crm').from('consultant').select('id, full_name, speciality:speciality_id(name)').is('deleted_at', null).order('full_name').limit(1000);
    if (role?.centre_id) q = q.eq('centre_id', role.centre_id);
    const { data } = await q;
    doctors = ((data ?? []) as unknown as { id: string; full_name: string; speciality: { name: string } | null }[]).map((d) => ({ id: d.id, label: `${d.full_name}${d.speciality ? ` · ${d.speciality.name}` : ''}` }));
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/launches" className="text-sm font-medium text-brand">‹ Doctor launches</Link>
      <h1 className="mt-2 page-title">Start a doctor launch</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot start a doctor launch.</p> : (
        <section className="mt-4 card max-w-xl p-5">
          {doctors.length === 0 ? <p className="text-sm text-slate-600">Add the doctor first in <Link href="/settings/consultants" className="font-medium text-brand">Settings → Consultants</Link>.</p>
            : <><p className="mb-4 text-sm text-slate-600">Not in the list? Add the doctor in <Link href="/settings/consultants" className="font-medium text-brand">Settings → Consultants</Link> first.</p><StartLaunchForm doctors={doctors} today={todayIST()} /></>}
        </section>
      )}
    </StaffShell>
  );
}
