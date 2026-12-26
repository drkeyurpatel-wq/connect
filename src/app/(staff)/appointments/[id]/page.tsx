import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { DayWords, RoomBack, RoomFacts, RoomHead, Stat } from '@/components/hq/Room';
import { NothingNow, StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import type { Doctor, Reason } from '@/lib/answers';
import { beside } from '@/lib/beside';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { plain } from '@/lib/line';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import type { VideoCall } from '@/lib/video';
import { wayLine } from '@/lib/way';
import { ChangeAppointment } from '../Forms';
import { TeleconsultForm } from '../TeleconsultForm';

type Page = {
  appt: {
    id: string; centre_id: string; centre: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; mobile: string | null; practice: boolean; lead_id: string | null; consultant_id: string; doctor: string | null; speciality: string | null;
    type: string | null; type_code: string | null; at: string; today: boolean; past: boolean; status: string; note: string | null; cancel_reason: string | null; cancel_note: string | null; moved: number; booked_at: string; booked_by: string | null; confirmed_at: string | null; confirmed_by: string | null;
  };
  visit_id: string | null; call: { id: string; code: string; name: string; due_at: string | null; attempts: number | null; mine: boolean; desk: string } | null; /** Only where a call by video is possible. `video`: this visit is one. `mine`: the reader is its doctor. */ tele: (VideoCall & { video: boolean; opens_at: string; mine: boolean | null }) | null; reasons: Reason[]; doctors: Doctor[]; can: { change: boolean; check_in: boolean };
};
const NOTICE: Record<string, string> = { booked: 'Booked. Tell the patient:', moved: 'Moved. Tell the patient:', cancelled: 'Cancelled.', no_show: 'Marked as did not come. The call centre calls the patient.' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One appointment: who, with whom, when, how sure it is, and what can be done with it. */
export default async function AppointmentPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const [{ data }, by] = await Promise.all([createClient().schema('crm').rpc('appointment_page', { p_appointment: params.id }), beside('appointment', params.id)]);
  const d = data as Page | null;
  if (!d) notFound();
  const a = d.appt; const has = (p: string) => permissions.has(p); const notice = searchParams.notice ? NOTICE[searchParams.notice] : undefined; const open = a.status === 'booked'; const came = a.status === 'arrived' || a.status === 'completed'; const tele = d.tele; const video = Boolean(tele?.video);
  const day = new Date(Date.parse(a.at) + 330 * 60_000).toISOString().slice(0, 10); const back = !mayOpen('/appointments', has) ? { href: '/', label: 'My work' } : { href: daysFrom(a.at) === 0 ? '/appointments' : `/appointments/day?date=${day}`, label: 'Appointments' };
  const line = wayLine([...(a.lead_id ? [{ key: 'enquiry', label: 'Enquiry', sub: null, done: true }] : []), { key: 'booked', label: 'Booked', sub: dayMonth(a.booked_at), done: true }, { key: 'sure', label: 'Said they are coming', sub: a.confirmed_at ? `${dayMonth(a.confirmed_at)}, ${clock(a.confirmed_at)}` : null, done: Boolean(a.confirmed_at), skip: !a.confirmed_at && !open },
    { key: 'came', label: video ? (a.status === 'no_show' ? 'Was not in the call' : a.status === 'arrived' ? 'In the call' : came ? 'Was in the call' : 'Video call') : a.status === 'no_show' ? 'Did not come' : came ? 'Came' : 'Comes in', sub: `${dayMonth(a.at)}, ${clock(a.at)}`, done: came, late: a.status === 'no_show' || (open && a.past) }, { key: 'seen', label: 'Seen by the doctor', sub: null, done: a.status === 'completed' }], a.status === 'cancelled');
  const step = d.can.check_in && a.today ? `appointment:${a.id}` : d.call?.mine ? `task:${d.call.id}` : null; const noLink = video && open && !tele?.made_at; const begins = Boolean(video && open && a.today && tele?.mine);

  return (
    <div>
      <RoomBack {...back} />
      {notice ? <p role="status" className="mb-3 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2.5 text-head font-semibold text-teal-900"><span>{notice}</span>{open ? <span data-keep-words> {dayWord(a.at)}, {clock(a.at)}, {plain(a.doctor)}</span> : null}</p> : null}
      <RoomHead who={{ id: a.person_id, name: a.name, h1: a.h1, age: a.age, sex: a.sex, language: a.language, mobile: a.mobile, practice: a.practice }} chart={mayOpen('/people/x', has)} here={by.here} line={line} lineLabel="The way of this visit"
        what={<span data-keep-words>{plain(a.doctor)}</span>} under={[a.speciality, a.centre]}
        chips={<>{a.type ? <Chip><span>{a.type}</span></Chip> : null}{a.status === 'cancelled' ? <Chip tone="bad"><span>Cancelled</span></Chip> : a.status === 'no_show' ? <Chip tone="bad"><span>{video ? 'Was not in the call' : 'Did not come'}</span></Chip> : came ? <Chip tone="good"><span>{!video ? 'Came' : a.status === 'arrived' ? 'In the call' : 'Was in the call'}</span></Chip> : a.confirmed_at ? <Chip tone="good"><span>Said they are coming</span></Chip> : <Chip tone="warn"><span>Not confirmed yet</span></Chip>}</>}
        stats={<><Stat label="Day" value={<DayWords day={a.at} />} sub={daysFrom(a.at) > 1 ? <><span>in</span> <span data-keep-words>{daysFrom(a.at)} days</span></> : null} /><Stat label="Time" value={<span data-keep-words>{clock(a.at)}</span>} />
          <Stat label="Moved" value={<span data-keep-words>{a.moved}</span>} sub={a.moved > 0 ? <span>{a.moved === 1 ? 'time' : 'times'}</span> : null} /></>} />

      {a.status === 'cancelled' ? <section className="mt-3 flex flex-wrap items-baseline gap-x-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2.5 text-head text-red-900"><b className="font-semibold">Cancelled</b>{a.cancel_reason ? <span>{a.cancel_reason}</span> : null}{a.cancel_note ? <span data-keep-words>“{a.cancel_note}”</span> : null}</section> : null}

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3 max-xl:order-2">
          {d.can.change ? <Panel><PanelHead title="Does something change?" /><div className="dense p-3"><ChangeAppointment key={a.at} id={a.id} centre={a.centre_id} doctor={d.doctors.find((x) => x.id === a.consultant_id) ?? { id: a.consultant_id, name: a.doctor ?? '', speciality: a.speciality, speciality_id: null }} past={a.past} reasons={d.reasons} /></div></Panel> : null}
          {d.tele && (d.can.change || d.tele.made_at) ? (
            <Panel><PanelHead title="Video call" /><div className="dense space-y-3 p-3"><p className="text-grid text-slate-700">{a.status === 'arrived' && video ? 'The doctor and the patient are in the call.' : !d.tele.made_at ? video ? 'Ask the doctor for the call link, paste it here, and send the patient their own link.' : 'If the opinion is given by video: ask the doctor for the call link, paste it here, and send the patient their own link.' : d.tele.joined_at ? <><span>The patient joined</span> <span data-keep-words>{clock(d.tele.joined_at)}</span></> : d.tele.missed_at ? <><span>The doctor was in the call at</span> <span data-keep-words>{clock(d.tele.missed_at)}</span>. <span>The patient was not there: phone them, and send a new link.</span></> : came || a.status === 'completed' ? 'The call has taken place.' : 'The link is ready. The patient has not joined yet.'}</p>
              {d.can.change ? <TeleconsultForm appointmentId={a.id} hasLink={Boolean(d.tele.made_at)} phone={a.mobile} language={a.language} /> : null}</div></Panel>) : null}
          <Panel><PanelHead title="About this visit" />
            {a.note ? <p className="border-b border-line px-3 py-2 text-grid" data-keep-words>{a.note}</p> : null}
            <div className="sm:grid sm:grid-cols-2 sm:divide-x sm:divide-line"><RoomFacts rows={[['Doctor', <span key="d" data-keep-words>{plain(a.doctor)}</span>, a.doctor], ['Speciality', a.speciality], ['Kind', a.type]]} />
              <RoomFacts rows={[['Hospital', <span key="h" data-keep-words>{a.centre}</span>, a.centre], ['Booked', <span key="b" data-keep-words>{dayMonth(a.booked_at)}{a.booked_by ? `, ${plain(a.booked_by)}` : ''}</span>, a.booked_at], ['Confirmed', <span key="c" data-keep-words>{a.confirmed_at ? `${dayMonth(a.confirmed_at)}${a.confirmed_by ? `, ${plain(a.confirmed_by)}` : ''}` : ''}</span>, a.confirmed_at]]} /></div>
            {a.lead_id && mayOpen('/leads/x', has) ? <p className="border-t border-line px-3 py-2 text-grid"><Link href={`/leads/${a.lead_id}`} className="font-medium text-teal-800 underline-offset-4 hover:underline">Open the enquiry</Link></p> : null}</Panel>
        </div>
        <div className="min-w-0 space-y-3 max-xl:order-1">
          {begins ? <StepLink href={`/?open=appointment:${a.id}`}>{Date.now() >= Date.parse(tele?.opens_at ?? a.at) ? 'Start the video call' : 'Open in my day'}</StepLink> : step ? <StepAside id={step} /> : d.visit_id && mayOpen('/opd/x', has) ? <StepLink href={`/opd/${d.visit_id}`}>Open the OPD visit</StepLink> : open && !(noLink && d.can.change) ? <NothingNow next={d.call ? { label: d.call.name, desk: d.call.desk, staff: null, due: d.call.due_at } : undefined} /> : null}
          {open && !a.confirmed_at && !d.call && daysFrom(a.at) > 1 ? <p className="px-1 text-xs text-slate-600">The call to confirm comes up the day before.</p> : null}
          <WhyAside risk={by.risk} reasons={by.reasons} steps={by.steps} person={a.person_id} phone={a.mobile} />
        </div>
      </div>
    </div>
  );
}
