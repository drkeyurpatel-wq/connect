import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { asFormValues, networkOptions } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { AccountForm } from '../../../NetForms';

/** Change a corporate account's details. */
export default async function AccountEdit({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('corporate_account').select('id, centre_id, kind, name, contact_name, contact_mobile, contact_email, employee_count, credit_days, owner_staff_id, notes, active').eq('id', params.id).is('deleted_at', null).maybeSingle();
  if (!data) notFound();
  const { centres, staff } = await networkOptions((data as { owner_staff_id: string | null }).owner_staff_id);
  const current = asFormValues(data as Record<string, unknown>);
  current.contact_mobile = current.contact_mobile.replace(/^\+91/, '');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/network/accounts/${params.id}`} className="text-sm font-medium text-brand">‹ {current.name}</Link>
      <h1 className="mt-2 page-title">Change details</h1>
      {permissions.has('network.manage') ? <AccountForm centres={centres} staff={staff} current={current} /> : <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot change accounts.</p>}
    </StaffShell>
  );
}
