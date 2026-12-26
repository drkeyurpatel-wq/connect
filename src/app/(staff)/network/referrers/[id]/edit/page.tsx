import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { asFormValues, networkOptions } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { ReferrerForm } from '../../../NetForms';

/** Change a referrer's details. */
export default async function ReferrerEdit({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('referrer').select('id, centre_id, kind, full_name, clinic_name, speciality_text, area, city, mobile, clinic_timings, tier, owner_staff_id, notes, active').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const { centres, staff } = await networkOptions((data as { owner_staff_id: string | null }).owner_staff_id);
  const current = asFormValues(data as Record<string, unknown>);
  current.mobile = current.mobile.replace(/^\+91/, '');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/network/referrers/${params.id}`} className="text-sm font-medium text-brand">‹ {current.full_name}</Link>
      <h1 className="mt-2 page-title">Change details</h1>
      {permissions.has('network.manage') ? <ReferrerForm centres={centres} staff={staff} current={current} /> : <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change referrers.</p>}
    </StaffShell>
  );
}
