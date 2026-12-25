import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { EVENT_TYPE } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';
import { EventForm } from '../EventForms';

export default async function EventNewPage() {
  const { profile, role, permissions } = await requireStaff();
  const { data } = await createClient().schema('crm').from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = ((data ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }));
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/events" className="text-sm font-medium text-brand">‹ Events</Link>
      <h1 className="mt-2 page-title">Add event</h1>
      {!permissions.has('programme.manage') ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot add events. Ask the marketing head or the unit head.</p>
        : <EventForm centres={centres} types={Object.entries(EVENT_TYPE).map(([value, label]) => ({ value, label }))} initial={{ centre_id: role?.centre_id ?? profile.home_centre_id ?? '' }} />}
    </StaffShell>
  );
}
