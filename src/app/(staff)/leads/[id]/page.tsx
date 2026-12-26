import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { RoomBack, RoomFacts, RoomHead, Stat } from '@/components/hq/Room';
import { NothingNow, StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Timeline } from '@/components/hq/Timeline';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import type { Reason } from '@/lib/answers';
import { STATUS_LABEL } from '@/lib/appointments';
import { beside } from '@/lib/beside';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { plain } from '@/lib/line';
import type { LogItem } from '@/lib/patient-chart';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { wayLine } from '@/lib/way';
import { Wish } from '@/components/hq/Wish';
import { CallScripts } from './CallScripts';
import { ChangeLead, TakeLead } from './LeadActions';

type Page = {
  lead: {
    id: string; centre_id: string; centre: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; mobile: string | null; practice: boolean; since: string; source: string | null; campaign: string | null; speciality: string | null; speciality_id: string | null; need: string | null; concern: string | null; payer: string | null; wants_on: string | null; wants_part: string | null;
    city: string | null; owner_id: string | null; owner: string | null; stage: string | null; stage_code: string | null; tried: number; first_minutes: number | null; closed_at: string | null; reason: string | null; until: string | null; close_note: string | null;
  };
  call: { id: string; code: string; name: string; due_at: string | null; attempts: number | null; mine: boolean; desk: string; staff: string | null } | null; appts: { id: string; at: string; status: string; doctor: string | null; type: string | null }[]; calls: { at: string; what: string; note: string | null; by: string | null }[];
  touches: { at: string; source: string | null; campaign: string | null }[]; reasons: Reason[]; staff: { id: string; name: string }[]; can: { work: boolean; assign: boolean; book: boolean };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Company', pmjay: 'PMJAY', other_scheme: 'Other scheme' };
const NEED: Record<string, string> = { surgical: 'Surgery or procedure', medical: 'Medical treatment', health_check: 'Health check', other: 'Something else' };

/** One enquiry: who, about what, how far it got, the next call, and what was said before. */
export default async function LeadPage({ params }: { params: { id: string } }) {
  const { profile, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const [{ data }, by] = await Promise.all([createClient().schema('crm').rpc('lead_page', { p_lead: params.id }), beside('lead', params.id)]);
  const d = data as Page | null;
  if (!d) notFound();
  const l = d.lead; const has = (p: string) => permissions.has(p); const next = d.appts.find((a) => a.status === 'booked') ?? null; const came = d.appts.find((a) => a.status === 'completed' || a.status === 'arrived') ?? null; const late = dueOf(d.call?.due_at)?.tone === 'late';
  const first = l.first_minutes === null ? null : l.first_minutes < 60 ? `${l.first_minutes} min` : l.first_minutes < 48 * 60 ? `${Math.round(l.first_minutes / 60)} h` : `${Math.round(l.first_minutes / 1440)} d`;
  const line = wayLine([{ key: 'enquiry', label: 'Enquiry', sub: `${dayMonth(l.since)}, ${clock(l.since)}`, done: true }, { key: 'call', label: 'First call', sub: first ? `after ${first}` : null, done: Boolean(first), late },
    { key: 'booked', label: 'Appointment', sub: next || came ? `${dayMonth((next ?? came)!.at)}, ${clock((next ?? came)!.at)}` : null, done: Boolean(next || came), late: late || !d.call }, { key: 'came', label: 'Came to the doctor', sub: came ? dayMonth(came.at) : null, done: Boolean(came) }], Boolean(l.closed_at));
  const log: LogItem[] = [...d.calls.map((c) => ({ at: c.at, kind: 'call', part: 'calls', what: c.what, note: c.note ?? undefined, by: c.by ?? undefined })), ...d.touches.map((t) => ({ at: t.at, kind: 'enquiry', part: 'visits', what: t.source ?? undefined, note: t.campaign ?? undefined })),
    ...(d.touches.length === 0 ? [{ at: l.since, kind: 'enquiry', part: 'visits', what: l.source ?? undefined, note: l.campaign ?? undefined }] : [])].sort((a, b) => b.at.localeCompare(a.at));

  return (
    <div>
      <RoomBack {...(mayOpen('/leads', has) ? { href: '/leads', label: 'Enquiries' } : { href: '/', label: 'My work' })} />
      <RoomHead who={{ id: l.person_id, name: l.name, h1: l.h1, age: l.age, sex: l.sex, language: l.language, mobile: l.mobile, practice: l.practice }} chart={mayOpen('/people/x', has)} here={by.here} line={line} lineLabel="The way of this enquiry"
        what={l.concern ? <span data-keep-words>{l.concern}</span> : l.speciality ? <span>{l.speciality}</span> : <span className="text-amber-800">Nobody has asked yet what it is about</span>} under={[l.concern ? l.speciality : null, l.city, l.centre]}
        chips={l.closed_at ? <Chip><span>Closed</span></Chip> : <><Chip tone={first ? 'none' : 'warn'}><span>{first ? l.stage : 'Not called yet'}</span></Chip>{l.wants_on && !next && !came ? <Chip><Wish on={l.wants_on} part={l.wants_part} /></Chip> : null}{!l.owner && !d.call ? <Chip tone="bad"><span>No desk has this</span></Chip> : null}</>}
        stats={<><Stat label="From" value={<span>{l.source ?? 'Not known yet'}</span>} sub={l.campaign ? <span className="block max-w-[11rem] truncate" data-keep-words>{l.campaign}</span> : null} />
          <Stat label="First call" value={first ? <span data-keep-words>{first}</span> : <span className={late ? 'text-red-700' : 'text-amber-800'}>Not yet</span>} sub={first ? <span>after the enquiry</span> : null} />
          <Stat label="Calls" value={<span data-keep-words>{d.calls.length}</span>} sub={l.tried ? <><span>tried</span> <span data-keep-words>{l.tried}</span></> : null} /><Stat label="With" value={l.owner ? <span className="block max-w-[10rem] truncate" data-keep-words>{plain(l.owner)}</span> : <span className="text-amber-800">Nobody</span>} /></>} />

      {l.closed_at ? <section className="mt-3 flex flex-wrap items-baseline gap-x-2 rounded-lg border border-line bg-white px-3 py-2.5 text-head"><b className="font-semibold">Closed</b>{l.reason ? <span>{l.reason}</span> : null}{l.until ? <><span>call again on</span> <span data-keep-words>{dayMonth(l.until)}</span></> : null}{l.close_note ? <span data-keep-words>“{l.close_note}”</span> : null}<span className="ml-auto text-xs text-slate-600" data-keep-words>{dayMonth(l.closed_at)}</span></section> : null}

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3 max-xl:order-2">
          <Panel><PanelHead title="What the patient wants" /><div className="sm:grid sm:grid-cols-2 sm:divide-x sm:divide-line">
            <RoomFacts rows={[['Speciality', l.speciality], ['Needs', l.need ? NEED[l.need] ?? null : null], ['Pays by', l.payer ? PAYER[l.payer] ?? null : null]]} /><RoomFacts rows={[['City', <span key="c" data-keep-words>{l.city}</span>, l.city], ['Hospital', <span key="h" data-keep-words>{l.centre}</span>, l.centre], ['Came in', <span key="s" data-keep-words>{dayWord(l.since)}, {clock(l.since)}</span>, l.since]]} /></div></Panel>
          {d.appts.length > 0 ? <Panel><PanelHead title="Appointments" /><ul className="divide-y divide-line text-grid">{d.appts.map((a) => <li key={a.id}><Link href={`/appointments/${a.id}`} className="flex min-h-11 flex-wrap items-center gap-x-4 px-3 py-1.5 hover:bg-slate-50 lg:min-h-9"><span className="w-40 shrink-0 font-semibold" data-keep-words>{dayWord(a.at)}, {clock(a.at)}</span><span className="min-w-0 flex-1 truncate" data-keep-words>{plain(a.doctor)}</span><span className="text-slate-600">{a.type}</span><Chip tone={a.status === 'no_show' ? 'bad' : a.status === 'completed' ? 'good' : 'none'}><span>{STATUS_LABEL[a.status] ?? a.status}</span></Chip></Link></li>)}</ul></Panel> : null}
          {d.can.work ? <Panel><PanelHead title="Without a call" note={<span>What happened outside the list</span>} /><div className="dense space-y-3 p-3"><ChangeLead key={`${d.calls.length}-${d.call?.due_at}`} id={l.id} reasons={d.reasons} staff={d.staff} />{l.owner_id !== profile.staff_id ? <TakeLead id={l.id} me={profile.staff_id} /> : null}</div></Panel> : null}
          <Panel><PanelHead title="What happened" /><Timeline log={log} /></Panel>
        </div>
        <div className="min-w-0 space-y-3 max-xl:order-1">
          {d.call?.mine ? <StepAside id={`task:${d.call.id}`} /> : l.closed_at ? null : <NothingNow next={d.call ? { label: d.call.name, desk: d.call.desk, staff: d.call.staff, due: d.call.due_at } : undefined} />}
          {d.can.book && !next && !d.call?.mine ? <StepLink href={`/appointments/new?lead=${l.id}`}>Book an appointment</StepLink> : null}
          <WhyAside risk={by.risk} reasons={by.reasons} steps={by.steps} person={l.person_id} phone={l.mobile} />
          {d.can.work && !d.call?.mine ? <div className="dense"><CallScripts specialityId={l.speciality_id} /></div> : null}
        </div>
      </div>
    </div>
  );
}
