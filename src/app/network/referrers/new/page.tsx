import Link from '@/components/shared/Link';
import { requireStaff } from '@/lib/staff';
import { networkOptions } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { ReferrerForm } from '../../NetForms';

/** Add a referring doctor, clinic or hospital. */
export default async function ReferrerNew() {
  const { profile, role, permissions } = await requireStaff();
  const { centres, staff } = await networkOptions();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/network" className="text-sm font-medium text-brand">‹ Network</Link>
      <h1 className="mt-2 page-title">Add referrer</h1>
      {permissions.has('network.manage') ? <ReferrerForm centres={centres} staff={staff} /> : <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add referrers.</p>}
    </StaffShell>
  );
}
