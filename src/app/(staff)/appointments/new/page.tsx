import { notFound } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { BookVisit } from '@/components/hq/BookVisit';
import { FindFirst } from '@/components/hq/FindFirst';
import { RoomBack, RoomHead } from '@/components/hq/Room';
import { SubHead } from '@/components/hq/Table';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import { Wish } from '@/components/hq/Wish';
import Link from '@/components/shared/Link';
import { patientAside } from '@/lib/aside';
import type { Week } from '@/lib/booking';
import { clock, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Page = { person: { id: string; name: string; h1: string; age: number | null; sex: string | null; practice: boolean }; lead_id: string | null; wants_on: string | null; wants_part: string | null; speciality_id: string | null; speciality: string | null; centre_id: string; centres: { id: string; name: string }[]; types: { code: string; name: string }[]; seen_doctor: string | null; booked: { id: string; at: string; doctor: string }[] };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const id = (v?: string) => (v && ID.test(v) ? v : null);

/** Books an appointment with the free times of all doctors in view. From a patient or an enquiry it goes straight there; otherwise the patient is found first. */
export default async function NewAppointmentPage({ searchParams }: { searchParams: { lead?: string; person?: string; centre?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('appointment.manage')) notFound(); const lead = id(searchParams.lead); const person = id(searchParams.person);
  if (!lead && !person) return <div className="max-w-2xl"><SubHead back="Appointments" backTo="/appointments" title="Book an appointment" note="Type the mobile number: a patient we know appears at once." /><div className="mt-3"><FindFirst to="/appointments/new" add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=book' : null} /></div></div>;
  const crm = createClient().schema('crm'); const { data } = await crm.rpc('booking_page', { p_person: person, p_lead: lead, p_centre: id(searchParams.centre) }); const d = data as Page | null; if (!d) notFound(); const p = d.person;
  // A wished day further away than a week opens the week it is in.
  const [{ data: free }, aside] = await Promise.all([crm.rpc('booking_week', { p_centre: d.centre_id, p_from: d.wants_on && Date.parse(d.wants_on) - Date.now() > 7 * 86_400_000 ? d.wants_on : null, p_days: 8 }), patientAside(p.id, d.centre_id)]);
  const week = (free as Week | null) ?? { from: '', days: [], doctors: [] }; const pe = aside?.person ?? null; const others = (aside?.open ?? []).filter((o) => o.kind !== 'appointment' && o.kind !== 'lead');
  return (
    <div>
      <RoomBack href={lead ? `/leads/${lead}` : `/people/${p.id}`} label={lead ? 'Enquiry' : 'Patient'} />
      <RoomHead who={{ id: p.id, name: p.name, h1: p.h1, age: p.age, sex: p.sex, language: pe?.lang ?? null, mobile: pe?.phones[0] ?? null, practice: p.practice }} chart={permissions.has('person.view')} here={pe?.here} what="Book an appointment" under={[pe?.city]}
        chips={<>{d.wants_on ? <Chip tone="info"><span><Wish on={d.wants_on} part={d.wants_part} /></span></Chip> : null}{d.speciality ? <Chip><span>Asked about</span> <span>{d.speciality}</span></Chip> : null}{pe?.card ? <Chip><span data-keep-words>{pe.card}</span></Chip> : null}{pe?.died_on ? <Chip tone="bad">The patient has died</Chip> : null}</>} stats={null} />
      <BookVisit key={`${d.centre_id}|${p.id}`} person={p.id} lead={d.lead_id} centre={d.centre_id} centres={d.centres} first={week} types={d.types} seen={d.seen_doctor} speciality={d.speciality_id} wish={d.wants_on} part={d.wants_part}
        aside={<>{d.booked.length > 0 ? <Panel><PanelHead title="Already booked" /><ul className="divide-y divide-line text-grid">{d.booked.map((b) => <li key={b.id}><Link href={`/appointments/${b.id}`} className="block px-3 py-2 hover:bg-slate-50"><b className="font-semibold" data-keep-words>{dayWord(b.at)}, {clock(b.at)}</b><span className="block text-xs text-slate-600" data-keep-words>{plain(b.doctor)}</span></Link></li>)}</ul></Panel> : null}
          {others.length > 0 ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2"><AlsoOpen rows={others} person={p.id} /></div></Panel> : null}</>} />
    </div>
  );
}
