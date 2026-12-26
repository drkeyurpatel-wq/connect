import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Wish } from '@/components/hq/Wish';
import { PageHead } from '@/components/line/PageHead';
import { ageSex } from '@/components/line/Slip';
import type { Doctor } from '@/lib/answers';
import { clock, dayWord } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { AddPersonForm } from '../../people/new/AddPersonForm';
import { BookForm } from '../Forms';

type Page = {
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; practice: boolean }; lead_id: string | null; wants_on: string | null; wants_part: string | null; speciality_id: string | null; speciality: string | null; centre_id: string; centres: { id: string; name: string }[];
  doctors: Doctor[]; types: { code: string; name: string }[]; seen_doctor: string | null; booked: { id: string; at: string; doctor: string }[];
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const back = (href: string, label: string) => <Link href={href} className="mb-1 inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">{label}</span></Link>;

/** Books an appointment. It starts with the mobile number; from a patient or an enquiry it goes straight to the doctor and the time. */
export default async function NewAppointmentPage({ searchParams }: { searchParams: { lead?: string; person?: string; centre?: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('appointment.manage')) notFound();
  const id = (v?: string) => (v && uuid.test(v) ? v : null);
  const lead = id(searchParams.lead); const person = id(searchParams.person);
  if (!lead && !person) {
    return (
      <div>
        <PageHead title="Book an appointment" back={back('/appointments', 'Appointments')} sub={<><span>Been here before?</span> <Link href="/people" className="font-medium text-teal-800 underline underline-offset-4">Find the patient by name</Link></>} />
        {permissions.has('person.edit') && permissions.has('contact.view') ? <AddPersonForm start={{ name: '', mobile: '' }} next="book" /> : null}
      </div>
    );
  }
  const { data } = await createClient().schema('crm').rpc('booking_page', { p_person: person, p_lead: lead, p_centre: id(searchParams.centre) });
  const d = data as Page | null;
  if (!d) notFound();
  const p = d.person;
  return (
    <div>
      <PageHead title="Book an appointment" back={lead ? back(`/leads/${lead}`, 'Enquiry') : back(`/people/${p.id}`, 'Patient')}
        sub={<><span className="text-lg font-semibold text-slate-900" data-keep-words>{p.name}</span> <span data-keep-words>{[ageSex(p.age, p.sex), p.h1].filter(Boolean).join(', ')}</span>{d.speciality ? <>, <span>asked about</span> <span>{d.speciality}</span></> : null}{d.wants_on ? <>. <b className="font-semibold text-teal-900"><Wish on={d.wants_on} part={d.wants_part} /></b></> : null}</>} />
      {d.booked.length > 0 ? <p className="mt-4 max-w-2xl rounded-lg bg-amber-50 px-4 py-3 text-base text-amber-900"><span className="font-semibold">Already booked</span>: {d.booked.map((b, i) => <span key={b.id}>{i > 0 ? '; ' : ''}<Link href={`/appointments/${b.id}`} className="underline underline-offset-4" data-keep-words>{dayWord(b.at)}, {clock(b.at)}, {b.doctor}</Link></span>)}</p> : null}
      <BookForm key={d.centre_id} person={p.id} lead={d.lead_id} centre={d.centre_id} centres={d.centres} doctors={d.doctors} doctor={d.seen_doctor} speciality={d.speciality_id} types={d.types} seen={Boolean(d.seen_doctor)} from={d.wants_on} />
    </div>
  );
}
