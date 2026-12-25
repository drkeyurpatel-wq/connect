import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { EVENT_TYPE } from '@/lib/events';
import { StaffShell } from '@/components/staff/StaffShell';
import { EventForm } from '../../EventForms';

export default async function EventEditPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const [{ data: ev }, { data: cs }] = await Promise.all([
    crm.from('programme').select('id, name, programme_type, centre_id, tagline, start_date, end_date, venue_name, venue_city, capacity, budget_paise, organiser_name, organiser_email, description, registration_open, settings').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
  ]);
  if (!ev || !permissions.has('programme.manage')) notFound();
  const e = ev as Record<string, unknown>;
  const initial: Record<string, string> = Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]));
  initial.budget = e.budget_paise ? String(Number(e.budget_paise) / 100) : '';
  // Signatories are kept as title -> name. Placeholder names ("TBD") are shown empty so they are filled in.
  const sigs = Object.entries(((e.settings as { certificate_signatories?: Record<string, string> } | null)?.certificate_signatories) ?? {});
  sigs.slice(0, 3).forEach(([title, name], i) => {
    initial[`sig_title_${i + 1}`] = title.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
    initial[`sig_name_${i + 1}`] = /tbd/i.test(String(name)) ? '' : String(name);
  });
  delete initial.settings;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/events/${params.id}`} className="text-sm font-medium text-brand">‹ {String(e.name)}</Link>
      <h1 className="mt-2 page-title">Change event details</h1>
      <EventForm centres={((cs ?? []) as { id: string; name: string }[]).map((c) => ({ value: c.id, label: c.name }))} types={Object.entries(EVENT_TYPE).map(([value, label]) => ({ value, label }))} initial={initial} />
    </StaffShell>
  );
}
