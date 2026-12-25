import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { LeadForm } from './LeadForm';

export default async function NewLeadPage() {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [centres, sources, specialities] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('source').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'),
  ]);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/leads" className="text-sm font-medium text-brand">‹ Leads</Link>
      <h1 className="mt-2 page-title">Add lead</h1>
      {permissions.has('lead.work') ? (
        <LeadForm
          centres={(centres.data ?? []).map((c) => ({ value: c.id as string, label: c.name as string }))}
          sources={(sources.data ?? []).map((s) => ({ value: s.code as string, label: s.name as string }))}
          specialities={(specialities.data ?? []).map((s) => ({ value: s.id as string, label: s.name as string }))}
          defaultCentre={role?.centre_id ?? profile.home_centre_id}
        />
      ) : (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add leads.</p>
      )}
    </StaffShell>
  );
}
