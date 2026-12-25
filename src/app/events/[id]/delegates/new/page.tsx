import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { DelegateForm } from '../../../EventForms';

/** Register a delegate by hand: at the desk on the day, or from a phone call. */
export default async function DelegateNewPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [{ data: ev }, { data: cats }] = await Promise.all([
    crm.from('programme').select('id, name').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('programme_category').select('id, name').eq('programme_id', params.id).eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  if (!ev) notFound();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${params.id}`} className="text-sm font-medium text-brand">‹ {(ev as { name: string }).name}</Link>
      <h1 className="mt-2 page-title">Add delegate</h1>
      {!permissions.has('programme.manage') ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add delegates.</p>
        : <DelegateForm eventId={params.id} categories={((cats ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }))} />}
    </StaffShell>
  );
}
