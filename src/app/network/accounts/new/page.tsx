import Link from '@/components/shared/Link';
import { requireStaff } from '@/lib/staff';
import { networkOptions } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { AccountForm } from '../../NetForms';

/** Add a corporate account, insurer or scheme. */
export default async function AccountNew() {
  const { profile, role, permissions } = await requireStaff();
  const { centres, staff } = await networkOptions();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/network?tab=accounts" className="text-sm font-medium text-brand">‹ Network</Link>
      <h1 className="mt-2 page-title">Add account</h1>
      {permissions.has('network.manage') ? <AccountForm centres={centres} staff={staff} /> : <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add accounts.</p>}
    </StaffShell>
  );
}
