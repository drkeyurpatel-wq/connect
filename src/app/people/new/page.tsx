import Link from '@/components/shared/Link';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { AddPersonForm } from './AddPersonForm';

export default async function NewPersonPage() {
  const { profile, role, permissions } = await requireStaff();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/people" className="text-sm font-medium text-brand">‹ Patients</Link>
      <h1 className="mt-2 page-title">Add patient</h1>
      {permissions.has('person.edit') && permissions.has('contact.view') ? (
        <AddPersonForm />
      ) : (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Your role cannot add patients. Ask the front desk or your supervisor.
        </p>
      )}
    </StaffShell>
  );
}
