import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { ageSex, DueText, Go, Stub } from '@/components/line/Slip';
import { phoneText, type Doctor, type Reason } from '@/lib/answers';
import { clock, dayMonth, daysFrom, dayWord, dueOf } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CheckInButton } from '../../opd/OpdForms';
import { ChangeAppointment } from '../Forms';
import { TeleconsultForm } from '../TeleconsultForm';

type Page = {
  appt: {
    id: string; centre_id: string; centre: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; mobile: string | null; practice: boolean; lead_id: string | null; consultant_id: string; doctor: string | null; speciality: string | null;
    type: string | null; type_code: string | null; at: string; today: boolean; past: boolean; status: string; note: string | null; cancel_reason: string | null; cancel_note: string | null; moved: number; booked_at: string; booked_by: string | null; confirmed_at: string | null; confirmed_by: string | null;
  };
  visit_id: string | null; call: { id: string; code: string; name: string; due_at: string | null; attempts: number | null; mine: boolean; desk: string } | null; tele: { made_at?: string; joined_at?: string | null } | null; reasons: Reason[]; doctors: Doctor[]; can: { change: boolean; check_in: boolean };
};
const NOTICE: Record<string, string> = { booked: 'Booked. Tell the patient:', moved: 'Moved. Tell the patient:', cancelled: 'Cancelled.', no_show: 'Marked as did not come. The call centre calls the patient.' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One appointment: who, with whom, when, and what can be done with it. */
export default async function AppointmentPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('appointment_page', { p_appointment: params.id });
  const d = data as Page | null;
  if (!d) notFound();
  const a = d.appt; const notice = searchParams.notice ? NOTICE[searchParams.notice] : undefined;
  const when = `${dayWord(a.at)}, ${clock(a.at)}`; const open = a.status === 'booked';

  return (
    <div>
      <Link href={daysFrom(a.at) === 0 ? '/appointments' : `/appointments/day?date=${new Date(Date.parse(a.at) + 330 * 60_000).toISOString().slice(0, 10)}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Appointments</span></Link>
      {notice ? <p role="status" className="mb-3 rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-900"><span>{notice}</span>{open ? <span data-keep-words> {when}, {a.doctor}</span> : null}</p> : null}
      <header className="slip">
        <Stub ticket={null} icon="appointments" time={dayMonth(a.at)} tone={a.status === 'no_show' ? 'late' : undefined} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-3 p-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="flex flex-wrap items-baseline gap-x-3"><Link href={`/people/${a.person_id}`} className="page-title break-words underline-offset-4 hover:underline" data-keep-words>{a.name}</Link><span className="text-base text-slate-600" data-keep-words>{[ageSex(a.age, a.sex), a.h1].filter(Boolean).join(', ')}</span></h1>
            <p className="text-lg font-semibold first-letter:uppercase" data-keep-words>{when}</p>
            <p className="text-base"><span data-keep-words>{[a.doctor, a.speciality].filter(Boolean).join(', ')}</span></p>
            <p className="text-base text-slate-600"><span>{a.type}</span><span data-keep-words>, {a.centre}</span>{a.practice ? <>, <span>practice</span></> : null}</p>
            <p className="text-base font-medium">{a.status === 'cancelled' ? <span className="text-red-800"><span>Cancelled</span>{a.cancel_reason ? <>: <span>{a.cancel_reason}</span></> : null}</span> : a.status === 'no_show' ? <span className="text-red-800">Did not come</span> : !open ? <span className="text-teal-800">Came</span>
              : a.confirmed_at ? <span className="text-teal-800">Said they are coming</span> : <span className="text-slate-600">Not confirmed yet</span>}</p>
          </div>
          {a.mobile ? <a href={`tel:${a.mobile}`} className="inline-flex min-h-12 items-center rounded-lg border border-slate-300 px-4 text-xl font-bold tracking-wide" data-keep-words>{phoneText(a.mobile)}</a> : null}
        </div>
      </header>

      <div className="mt-6 max-w-2xl space-y-8">
        {d.can.check_in && a.today && a.type_code !== 'TELECONSULT' ? <CheckInButton appointmentId={a.id} /> : d.visit_id && permissions.has('opd.view') ? <Go href={`/opd/${d.visit_id}`}>Open the OPD visit</Go> : null}
        {d.call ? (
          <section className={d.call.mine ? 'rounded-lg border-2 border-teal-700 p-4' : ''}><p className="text-lg font-semibold">{d.call.name}</p>
            <p className="text-base"><span className="text-slate-600">{d.call.desk}</span>, <DueText due={dueOf(d.call.due_at)} />{d.call.attempts ? <span className="text-slate-600">, <span>tried</span> {d.call.attempts}</span> : null}</p>
            {d.call.mine ? <p className="mt-3"><Go href={`/do/${d.call.id}`}>Call the patient</Go></p> : null}</section>
        ) : null}
        {d.tele && (d.can.change || d.tele.made_at) ? (
          <section><h2 className="mb-2 text-lg font-semibold">Video call</h2>
            <p className="mb-3 text-base text-slate-700">{!d.tele.made_at ? 'Ask the doctor for the call link, paste it here, and send the patient their own link.' : d.tele.joined_at ? <><span>The patient joined</span> {clock(d.tele.joined_at)}</> : 'The link is ready. The patient has not joined yet.'}</p>
            {d.can.change ? <TeleconsultForm appointmentId={a.id} hasLink={Boolean(d.tele.made_at)} /> : null}</section>
        ) : null}
        {d.can.change ? <section><h2 className="mb-3 text-lg font-semibold">Does something change?</h2><ChangeAppointment key={a.at} id={a.id} centre={a.centre_id} doctor={d.doctors.find((x) => x.id === a.consultant_id) ?? { id: a.consultant_id, name: a.doctor ?? '', speciality: a.speciality, speciality_id: null }} past={a.past} reasons={d.reasons} /></section> : null}
        <section className="border-t border-slate-200 pt-4 text-base text-slate-600">
          {a.note ? <p className="mb-1 text-slate-900" data-keep-words>{a.note}</p> : null}
          <p><span>Booked</span> {dayWord(a.booked_at)}{a.booked_by ? <span data-keep-words>, {a.booked_by}</span> : null}{a.moved > 0 ? <>, <span>{a.moved === 1 ? 'moved once' : `moved ${a.moved} times`}</span></> : null}</p>
          {a.confirmed_at ? <p><span>Confirmed</span> {dayMonth(a.confirmed_at)}, {clock(a.confirmed_at)}{a.confirmed_by ? <span data-keep-words>, {a.confirmed_by}</span> : null}</p> : null}
          {a.cancel_note ? <p data-keep-words>{a.cancel_note}</p> : null}
          {a.lead_id && permissions.has('lead.view') ? <Link href={`/leads/${a.lead_id}`} className="inline-flex min-h-11 items-center font-medium text-teal-800">Open the enquiry</Link> : null}
        </section>
      </div>
    </div>
  );
}
