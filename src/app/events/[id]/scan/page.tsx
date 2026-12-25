import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { Scanner } from './Scanner';

/** Check-in at the gate by scanning badges with the phone's camera. */
export default async function ScanPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('programme_summary').select('id, name').eq('id', params.id).maybeSingle();
  const ev = data as { id: string; name: string } | null;
  if (!ev) notFound();
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${ev.id}`} className="text-sm font-medium text-brand">‹ {ev.name}</Link>
      <h1 className="mt-2 page-title">Scan badges</h1>
      {!permissions.has('programme.manage') ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot check in delegates.</p>
      ) : (
        <div className="mt-3"><Scanner eventId={ev.id} /></div>
      )}
    </StaffShell>
  );
}
