import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PageHead } from '@/components/line/PageHead';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { LeadForm } from './LeadForm';

/** A new enquiry. Saving opens the call page, where the appointment is booked or the next call is fixed. */
export default async function NewLeadPage({ searchParams }: { searchParams: { q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('lead.work')) notFound();
  const crm = createClient().schema('crm');
  const [centres, sources, specialities] = await Promise.all([
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('source').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'),
  ]);
  const q = (searchParams.q ?? '').trim().slice(0, 80); const digits = q.replace(/\D/g, '');
  return (
    <div>
      <PageHead title="New enquiry" back={<Link href="/leads" className="mb-1 inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Enquiries</span></Link>} />
      <LeadForm centres={(centres.data ?? []).map((c) => ({ value: c.id as string, label: c.name as string }))} sources={(sources.data ?? []).map((s) => ({ value: s.code as string, label: s.name as string }))}
        specialities={(specialities.data ?? []).map((s) => ({ value: s.id as string, label: s.name as string }))} defaultCentre={role?.centre_id ?? getFilters().centre ?? profile.home_centre_id} start={{ name: digits.length >= 4 ? '' : q, mobile: digits.length >= 4 ? digits : '' }} />
    </div>
  );
}
