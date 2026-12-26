import { notFound } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { patientAside } from '@/lib/aside';
import { beside } from '@/lib/beside';
import { clock, dayMonth, lasts } from '@/lib/due';
import { plain } from '@/lib/line';
import { OPINION_ADVICE, OPINION_SOURCE, OPINION_STATUS, SHARED_HOW } from '@/lib/opinion';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type O = { id: string; centre_id: string; ref: string; person_id: string; full_name: string; health1_id: string; speciality_name: string | null; consultant_name: string | null; source: string; question: string; current_advice: string | null; status: string; opinion: string | null; advice: string | null; opinion_at: string | null; opinion_by_name: string | null; shared_how: string | null; shared_at: string | null; appointment_id: string | null; cancel_note: string | null; created_at: string; decision: string | null; decided_at: string | null; decided_by_name: string | null; decision_note: string | null; decline_reason: string | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const WANTS: Record<string, string> = { comes: 'Comes to us', thinking: 'Still thinking', no: 'Does not want it' };
const When = ({ at }: { at: string }) => <span data-keep-words>{dayMonth(at)}, {clock(at)}</span>;

/** One request for a second opinion: the question, what our doctor says, and what the patient wants after hearing it. The next step stands beside it. */
export default async function OpinionPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id) || !permissions.has('opinion.view')) notFound(); const crm = createClient().schema('crm');
  const { data } = await crm.from('second_opinion_live').select('id, centre_id, ref, person_id, full_name, health1_id, speciality_name, consultant_name, source, question, current_advice, status, opinion, advice, opinion_at, opinion_by_name, shared_how, shared_at, appointment_id, cancel_note, created_at, decision, decided_at, decided_by_name, decision_note, decline_reason').eq('id', params.id).maybeSingle();
  const o = data as O | null; if (!o) notFound();
  const [side, aside, papers] = await Promise.all([beside('opinion', o.id), patientAside(o.person_id, o.centre_id), permissions.has('documents.view') ? crm.from('patient_document').select('id', { count: 'exact', head: true }).eq('person_id', o.person_id).is('deleted_at', null) : Promise.resolve({ count: null }), crm.rpc('log_read', { p_table: 'second_opinion', p_row_id: o.id, p_person_id: o.person_id, p_centre_id: o.centre_id })]);
  const st = OPINION_STATUS[o.status]; const over = o.status === 'cancelled' || (o.status === 'shared' && o.decision !== 'thinking'); const n = papers.count; const others = (aside?.open ?? []).filter((x) => x.kind !== 'opinion'); const took = (from: string, to: string) => <span data-keep-words>{lasts(Math.round((Date.parse(to) - Date.parse(from)) / 60_000))}</span>;
  return (
    <div>
      <RoomBack href="/opinions" label="Second opinions" />
      <RoomHead who={{ id: o.person_id, name: o.full_name, h1: o.health1_id, age: side.age, sex: side.sex, language: side.language, mobile: side.phone }} chart={permissions.has('person.view')} here={side.here} what={<><span>Second opinion</span> <span className="font-normal text-slate-600" data-keep-words>{o.ref}</span></>} under={[aside?.person.city]}
        chips={<><Chip tone={o.status === 'cancelled' ? 'bad' : o.status === 'received' ? 'warn' : o.status === 'opinion_given' ? 'good' : 'none'}>{o.status === 'shared' && o.decision ? WANTS[o.decision] : st?.label ?? o.status}</Chip>{o.speciality_name ? <Chip><span>{o.speciality_name}</span></Chip> : null}</>}
        stats={<><Stat label="Asked" value={<When at={o.created_at} />} /><Stat label="Doctor" value={o.consultant_name ? <span data-keep-words>{plain(o.consultant_name)}</span> : <span>Nobody yet</span>} />{o.opinion_at ? <Stat label="Answered after" value={took(o.created_at, o.opinion_at)} /> : <Stat label="Waiting for" value={over ? <span>–</span> : took(o.created_at, new Date().toISOString())} />}</>} />
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-3">
          <Panel><PanelHead title="The question" note={<span>{OPINION_SOURCE[o.source] ?? o.source}</span>} /><div className="space-y-3 p-3 text-head leading-relaxed"><p className="whitespace-pre-line" data-keep-words>{o.question}</p>{o.current_advice ? <div><p className="text-xs font-medium text-slate-600">What they were told elsewhere</p><p className="whitespace-pre-line text-grid" data-keep-words>{o.current_advice}</p></div> : null}
            {n !== null ? <p className="text-grid">{n === 0 ? <span className="font-medium text-amber-800">No report has been added yet. The doctor needs them.</span> : null} <Link href={`/people/${o.person_id}?tab=papers`} className="font-medium text-teal-800 underline underline-offset-2">{n === 0 ? 'Add the reports' : <><span>Reports</span> <span data-keep-words>({n})</span></>}</Link></p> : null}</div></Panel>
          <Panel><PanelHead title="The opinion" note={o.opinion_at ? <><When at={o.opinion_at} />{o.opinion_by_name ? <span data-keep-words>, {plain(o.opinion_by_name)}</span> : null}</> : null} />{o.opinion ? <div className="space-y-2 p-3 text-head leading-relaxed"><p className="font-semibold">{OPINION_ADVICE[o.advice ?? ''] ?? o.advice}</p><p className="whitespace-pre-line" data-keep-words>{o.opinion}</p></div> : <p className="p-3 text-grid text-slate-600">{o.status === 'cancelled' ? 'No opinion was written.' : 'Not written yet.'}</p>}</Panel>
          {o.shared_at || o.decision ? <Panel><PanelHead title="What the patient wants" note={o.shared_at ? <><span>Told</span> <When at={o.shared_at} />, <span>{SHARED_HOW[o.shared_how ?? ''] ?? o.shared_how}</span></> : null} />
            <div className="space-y-1.5 p-3 text-head"><p className="font-semibold">{o.decision ? WANTS[o.decision] : 'Not written down'}{o.decline_reason ? <>: <span>{o.decline_reason}</span></> : null}</p>{o.decision_note ? <p data-keep-words>{o.decision_note}</p> : null}{o.decided_at ? <p className="text-xs text-slate-600"><When at={o.decided_at} />{o.decided_by_name ? <span data-keep-words>, {plain(o.decided_by_name)}</span> : null}</p> : null}{o.appointment_id ? <p className="text-grid"><Link href={`/appointments/${o.appointment_id}`} className="font-medium text-teal-800 underline underline-offset-2">The visit that was booked</Link></p> : null}</div></Panel> : null}
          {o.status === 'cancelled' ? <Panel><PanelHead title="Cancelled" /><p className="p-3 text-head" data-keep-words>{o.cancel_note}</p></Panel> : null}
        </div>
        <div className="space-y-3">
          {over ? null : <StepAside id={`opinion:${o.id}`} />}
          {o.status === 'shared' && !o.decision && permissions.has('appointment.manage') ? <Panel><div className="p-3"><StepLink href={`/appointments/new?person=${o.person_id}`} quiet>Book a visit</StepLink></div></Panel> : null}
          <WhyAside risk={side.risk} reasons={side.reasons} steps={side.steps} person={o.full_name} phone={side.phone} />
          {others.length > 0 ? <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2"><AlsoOpen rows={others} person={o.person_id} /></div></Panel> : null}
        </div>
      </div>
    </div>
  );
}
