import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { AddHomeCareForm } from '../HomeForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Arrange home care for a patient (opened from their stay or patient page). */
export default async function NewHomeCarePage({ searchParams }: { searchParams: { person?: string; stay?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('discharge.work') || permissions.has('followup.work') || permissions.has('stay.plan') || permissions.has('admission.manage');
  const personId = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const stayId = searchParams.stay && uuid.test(searchParams.stay) ? searchParams.stay : '';
  const { data } = can && personId ? await createClient().schema('crm').from('person').select('id, full_name, health1_id, area, city, pincode').eq('id', personId).is('deleted_at', null).maybeSingle() : { data: null };
  const p = data as { id: string; full_name: string; health1_id: string; area: string | null; city: string | null; pincode: string | null } | null;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={stayId ? `/inpatients/${stayId}` : p ? `/people/${p.id}` : '/home-care'} className="text-sm font-medium text-brand">‹ Back</Link>
      <h1 className="mt-2 page-title">Arrange home care</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot arrange home care.</p>
        : !p ? <p className="mt-5 card p-4 text-sm text-slate-600">Open the patient first, then tap &quot;Arrange home care&quot;. <Link href="/people" className="font-medium text-brand">Find the patient</Link></p> : (
        <section className="mt-4 card max-w-xl p-4">
          <p className="mb-4 text-base">For <Link href={`/people/${p.id}`} className="font-semibold text-brand">{p.full_name}</Link> · {p.health1_id}</p>
          <AddHomeCareForm personId={p.id} stayId={stayId} today={todayIST()} address={[p.area, p.city, p.pincode].filter(Boolean).join(', ')} mobile="" />
        </section>
      )}
    </StaffShell>
  );
}
