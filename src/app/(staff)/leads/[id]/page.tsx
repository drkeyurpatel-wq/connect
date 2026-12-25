import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { ageSex, DueText, Go, Stub } from '@/components/line/Slip';
import { CALL_WORD, phoneText, type Reason } from '@/lib/answers';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { STATUS_LABEL } from '@/lib/appointments';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CallScripts } from './CallScripts';
import { ChangeLead, TakeLead } from './LeadActions';

type Page = {
  lead: {
    id: string; centre_id: string; centre: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; language: string | null; mobile: string | null; practice: boolean; since: string; source: string | null; campaign: string | null; speciality: string | null; speciality_id: string | null; need: string | null; concern: string | null; payer: string | null;
    city: string | null; owner_id: string | null; owner: string | null; stage: string | null; stage_code: string | null; tried: number; first_minutes: number | null; closed_at: string | null; reason: string | null; until: string | null; close_note: string | null;
  };
  call: { id: string; code: string; name: string; due_at: string | null; attempts: number | null; mine: boolean; desk: string; staff: string | null } | null; appts: { id: string; at: string; status: string; doctor: string | null; type: string | null }[]; calls: { at: string; what: string; note: string | null; by: string | null }[];
  touches: { at: string; source: string | null; campaign: string | null }[]; reasons: Reason[]; staff: { id: string; name: string }[]; can: { work: boolean; assign: boolean; book: boolean };
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Company', pmjay: 'PMJAY', other_scheme: 'Other scheme' };
const NEED: Record<string, string> = { surgical: 'Surgery or procedure', medical: 'Medical treatment', health_check: 'Health check', other: 'Something else' };
const LANGUAGE: Record<string, string> = { en: 'English', gu: 'Gujarati', hi: 'Hindi' };

/** One enquiry: who, about what, the next call or the booked visit, and what was said before. */
export default async function LeadPage({ params }: { params: { id: string } }) {
  const { profile, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const { data } = await createClient().schema('crm').rpc('lead_page', { p_lead: params.id });
  const d = data as Page | null;
  if (!d) notFound();
  const l = d.lead; const next = d.appts.find((a) => a.status === 'booked');
  const facts = ([['Asked about', l.concern ?? l.speciality], ['Speciality', l.concern ? l.speciality : null], ['Needs', l.need ? NEED[l.need] : null], ['Pays by', l.payer ? PAYER[l.payer] : null], ['Speaks', l.language ? LANGUAGE[l.language] : null], ['City', l.city], ['Hospital', l.centre], ['With', l.owner ?? 'Nobody'],
    ['First call', l.first_minutes === null ? 'Not yet' : l.first_minutes < 60 ? `after ${l.first_minutes} min` : `after ${Math.round(l.first_minutes / 60)} h`]] as [string, string | null][]).filter(([, v]) => v);

  return (
    <div>
      <Link href="/leads" className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">‹ <span className="ml-1">Enquiries</span></Link>
      <header className="slip">
        <Stub ticket={null} icon="leads" tone={!l.closed_at && d.call ? dueOf(d.call.due_at)?.tone : undefined} />
        <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-8 gap-y-3 p-3 sm:px-5">
          <div className="min-w-0 flex-1 basis-72">
            <h1 className="flex flex-wrap items-baseline gap-x-3"><Link href={`/people/${l.person_id}`} className="page-title break-words underline-offset-4 hover:underline" data-keep-words>{l.name}</Link><span className="text-base text-slate-600" data-keep-words>{[ageSex(l.age, l.sex), l.h1].filter(Boolean).join(', ')}</span></h1>
            <p className="text-lg font-semibold">{l.closed_at ? <span className="text-slate-700"><span>Closed</span>{l.reason ? <>: <span>{l.reason}</span></> : null}{l.until ? <>, <span>call again on</span> {dayMonth(l.until)}</> : null}</span> : <span>{l.first_minutes === null ? 'Not called yet' : l.stage}</span>}</p>
            <p className="text-base text-slate-600"><span>{l.source}</span>{l.campaign ? <span data-keep-words>, {l.campaign}</span> : null}, <span data-keep-words>{dayWord(l.since)}, {clock(l.since)}</span>{l.practice ? <>, <span>practice</span></> : null}</p>
            {l.closed_at && l.close_note ? <p className="text-base" data-keep-words>{l.close_note}</p> : null}
          </div>
          {l.mobile ? <a href={`tel:${l.mobile}`} className="inline-flex min-h-12 items-center rounded-lg border border-slate-300 px-4 text-xl font-bold tracking-wide" data-keep-words>{phoneText(l.mobile)}</a> : null}
        </div>
      </header>

      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-8">
          {d.call ? (
            <section className={d.call.mine ? 'rounded-lg border-2 border-teal-700 p-4' : 'rounded-lg border border-slate-300 p-4'}>
              <p className="text-lg font-semibold">{d.call.name}</p>
              <p className="text-base"><DueText due={dueOf(d.call.due_at)} />{l.tried ? <span className="text-slate-600">, <span>tried</span> {l.tried}</span> : null}{!d.call.mine ? <span className="block text-slate-600"><span>{d.call.desk}</span>{d.call.staff ? <span data-keep-words>, {d.call.staff}</span> : null}</span> : null}</p>
              {d.call.mine ? <p className="mt-3"><Go href={`/do/${d.call.id}`}>Call the patient</Go></p> : null}
            </section>
          ) : null}
          {next ? <section className="rounded-lg border border-slate-300 p-4"><p className="text-lg font-semibold"><span>Booked for</span> <span data-keep-words>{dayWord(next.at)}, {clock(next.at)}</span></p><p className="text-base text-slate-600" data-keep-words>{next.doctor}</p><p className="mt-3"><Go href={`/appointments/${next.id}`} kind="plain">Open</Go></p></section>
            : d.can.book ? <p><Go href={`/appointments/new?lead=${l.id}`} kind={d.call?.mine ? 'plain' : 'main'}>Book an appointment</Go></p> : null}
          {d.can.work ? <section><h2 className="mb-3 text-lg font-semibold">Without a call</h2><ChangeLead key={`${d.calls.length}-${d.call?.due_at}`} id={l.id} reasons={d.reasons} staff={d.staff} /></section> : null}
          {d.can.work && l.owner_id !== profile.staff_id ? <TakeLead id={l.id} me={profile.staff_id} /> : null}
          {d.can.work ? <CallScripts specialityId={l.speciality_id} /> : null}
        </div>
        <div className="min-w-0 space-y-8">
          <dl className="divide-y divide-slate-200 border-y border-slate-200">{facts.map(([k, v]) => <div key={k} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-base"><dt className="text-slate-600">{k}</dt><dd className="font-medium" data-keep-words={k === 'City' || k === 'Hospital' || (k === 'With' && l.owner) || k === 'Asked about' ? true : undefined}>{v}</dd></div>)}</dl>
          <section><h2 className="text-lg font-semibold">Calls</h2>
            {d.calls.length === 0 ? <p className="mt-1 text-base text-slate-600">No call yet.</p> : (
              <ol className="mt-1 divide-y divide-slate-200">{d.calls.map((c, i) => <li key={i} className="py-2.5 text-base"><span className="font-medium">{CALL_WORD[c.what] ?? c.what}</span> <span className="text-slate-600" data-keep-words>{dayWord(c.at)}, {clock(c.at)}{c.by ? `, ${c.by}` : ''}</span>{c.note ? <span className="block" data-keep-words>{c.note}</span> : null}</li>)}</ol>)}</section>
          {d.appts.filter((a) => a !== next).length > 0 ? <section><h2 className="text-lg font-semibold">Earlier appointments</h2><ul className="mt-1 divide-y divide-slate-200">{d.appts.filter((a) => a !== next).map((a) => <li key={a.id} className="py-1 text-base"><Link href={`/appointments/${a.id}`} className="flex min-h-11 flex-wrap items-center gap-x-3"><span className="font-medium" data-keep-words>{dayWord(a.at)}, {clock(a.at)}</span><span className="text-slate-600" data-keep-words>{a.doctor}</span><span>{STATUS_LABEL[a.status] ?? a.status}</span></Link></li>)}</ul></section> : null}
          {d.touches.length > 1 || d.touches.some((t) => t.campaign) ? <section><h2 className="text-lg font-semibold">Where they came from</h2><ul className="mt-1 space-y-1 text-base">{d.touches.map((t, i) => <li key={i}><span className="font-medium">{t.source}</span>{t.campaign ? <span data-keep-words>, {t.campaign}</span> : null} <span className="text-slate-600" data-keep-words>{dayWord(t.at)}</span></li>)}</ul></section> : null}
          {permissions.has('person.view') ? <Link href={`/people/${l.person_id}`} className="inline-flex min-h-11 items-center text-base font-medium text-teal-800">Everything about this patient</Link> : null}
        </div>
      </div>
    </div>
  );
}
