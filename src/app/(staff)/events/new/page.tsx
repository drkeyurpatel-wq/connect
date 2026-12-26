import { notFound } from 'next/navigation';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { EVENT_TYPE } from '@/lib/events';
import { place } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { EventForm } from '../EventForms';

/** A conference, a workshop or a talk is added. */
export default async function EventNewPage() {
  const { profile, role, permissions } = await requireStaff(); if (!permissions.has('programme.manage')) notFound();
  const { data } = await createClient().schema('crm').from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
  const centres = ((data ?? []) as { id: string; name: string }[]).filter((c) => !role?.centre_id || c.id === role.centre_id).map((c) => ({ value: c.id, label: place(c.name) ?? c.name }));
  return (
    <>
      <SubHead back="Events" backTo="/events" title="Add an event" note="A conference, a workshop, a talk or a day for staff." />
      <EventForm centres={centres} types={Object.entries(EVENT_TYPE).map(([value, label]) => ({ value, label }))} initial={{ centre_id: role?.centre_id ?? profile.home_centre_id ?? '' }}>
        <Panel><PanelHead title="What comes next" /><ol className="list-inside list-decimal space-y-1.5 p-3 text-grid text-slate-700"><li>Add the programme, the faculty and the kinds of registration.</li><li>Make a registration page, or add delegates by hand.</li><li>Print the badges. The gate scans them on the day.</li><li>Issue certificates to everybody who came.</li></ol></Panel>
      </EventForm>
    </>
  );
}
