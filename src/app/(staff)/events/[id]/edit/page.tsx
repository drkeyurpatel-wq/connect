import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { RoomFacts } from '@/components/hq/Room';
import { EVENT_TYPE } from '@/lib/events';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { EventForm } from '../../EventForms';

/** The details of an event are changed. */
export default async function EventEditPage({ params }: { params: { id: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('programme.manage')) notFound();
  const crm = createClient().schema('crm');
  const [{ data: ev }, { data: cs }, { data: sum }] = await Promise.all([
    crm.from('programme').select('id, name, programme_type, centre_id, tagline, start_date, end_date, venue_name, venue_city, capacity, budget_paise, organiser_name, organiser_email, description, registration_open, settings').eq('id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('programme_summary').select('registrations, registered, pending, attended').eq('id', params.id).maybeSingle(),
  ]);
  if (!ev) notFound();
  const e = ev as Record<string, unknown>; const initial: Record<string, string> = Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]));
  initial.budget = e.budget_paise ? String(Number(e.budget_paise) / 100) : '';
  // Signatories are kept as title -> name. Placeholder names ("TBD") are shown empty so they are filled in.
  const sigs = Object.entries(((e.settings as { certificate_signatories?: Record<string, string> } | null)?.certificate_signatories) ?? {});
  sigs.slice(0, 3).forEach(([title, name], i) => {
    initial[`sig_title_${i + 1}`] = title.replace(/_/g, ' ').replace(/\b\w/g, (m) => m.toUpperCase());
    initial[`sig_name_${i + 1}`] = /tbd/i.test(String(name)) ? '' : String(name);
  });
  delete initial.settings; const n = sum as { registrations: number; registered: number; pending: number; attended: number } | null; const centres = ((cs ?? []) as { id: string; name: string }[]).filter((c) => !role?.centre_id || c.id === role.centre_id || c.id === e.centre_id);
  return (
    <>
      <SubHead back={String(e.name)} backTo={`/events/${params.id}`} title="Change the details" />
      <EventForm centres={centres.map((c) => ({ value: c.id, label: place(c.name) ?? c.name }))} types={Object.entries(EVENT_TYPE).map(([value, label]) => ({ value, label }))} initial={initial}>
        {n ? <Panel><PanelHead title="Delegates so far" /><div className="pb-1.5"><RoomFacts rows={[['On the list', n.registrations], ['Registered', n.registered], ['Waiting for approval', n.pending], ['Came', n.attended]]} /></div></Panel> : null}
        <Panel><PanelHead title="Good to know" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>The name, the days and the venue are printed on badges and certificates and shown on the registration page.</li><li>Certificates that are out already keep the names that were printed.</li></ul></Panel>
      </EventForm>
    </>
  );
}
