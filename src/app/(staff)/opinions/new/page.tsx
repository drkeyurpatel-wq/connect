import { notFound } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { FindFirst } from '@/components/hq/FindFirst';
import { RoomBack, RoomHead } from '@/components/hq/Room';
import { SubHead } from '@/components/hq/Table';
import { Panel, PanelHead } from '@/components/hq/ui';
import { patientAside } from '@/lib/aside';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { NewOpinionForm } from '../OpinionForms';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A new request for a second opinion: the patient first, then the question. */
export default async function NewOpinionPage({ searchParams }: { searchParams: { person?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('opinion.manage')) notFound(); const id = searchParams.person && ID.test(searchParams.person) ? searchParams.person : null;
  if (!id) return <div className="max-w-2xl"><SubHead back="Second opinions" backTo="/opinions" title="New second opinion" note="Type the mobile number: a patient we know appears at once." /><div className="mt-3"><FindFirst to="/opinions/new" add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=opinion' : null} /></div></div>;
  const crm = createClient().schema('crm'); const { data } = await crm.from('person').select('id, full_name, health1_id, centre_id').eq('id', id).is('deleted_at', null).maybeSingle(); const pe = data as { id: string; full_name: string; health1_id: string; centre_id: string } | null; if (!pe) notFound(); const centre = role?.centre_id ?? getFilters().centre ?? pe.centre_id;
  const [d, s, aside] = await Promise.all([crm.from('consultant').select('id, full_name, speciality_id').eq('centre_id', centre).eq('active', true).is('deleted_at', null).order('full_name').limit(500), crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name').limit(200), patientAside(pe.id, centre)]);
  const doctors = ((d.data ?? []) as { id: string; full_name: string; speciality_id: string | null }[]).map((x) => ({ id: x.id, name: x.full_name, speciality_id: x.speciality_id })); const p = aside?.person ?? null; const open = aside?.open ?? [];
  return (
    <div>
      <RoomBack href={`/people/${pe.id}`} label="Patient" />
      <RoomHead who={{ id: pe.id, name: pe.full_name, h1: pe.health1_id, age: p?.age ?? null, sex: p?.sex ?? null, language: p?.lang ?? null, mobile: p?.phones[0] ?? null }} chart={permissions.has('person.view')} here={p?.here} what="New second opinion" under={[p?.city]} stats={null} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <Panel><PanelHead title="The question" /><NewOpinionForm personId={pe.id} centreId={centre} doctors={doctors} specialities={(s.data ?? []) as { id: string; name: string }[]} /></Panel>
        {open.length > 0 ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2"><AlsoOpen rows={open} person={pe.id} /></div></Panel> : null}
      </div>
    </div>
  );
}
