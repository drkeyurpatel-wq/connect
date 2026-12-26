'use client';

import { useState } from 'react';
import { ArrowRight, Check, ClipboardCheck } from 'lucide-react';
import Link from '@/components/shared/Link';
import { stepHere } from '@/app/(staff)/queue-actions';
import { TeleconsultForm } from '@/app/(staff)/appointments/TeleconsultForm';
import { DayPick, fieldClass, ReasonPick } from '@/components/line/pick';
import type { Reason } from '@/lib/answers';
import { DAYCARE_STATUS } from '@/lib/daycare';
import { clock, dayMonth, daysFrom, dayWord, dueOf, span } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { HC_STATUS } from '@/lib/healthcheck';
import type { RequestFacts } from '@/lib/insurance';
import { OPINION_ADVICE } from '@/lib/opinion';
import { OT_STATUS, OUT_TO, otNextSteps } from '@/lib/ot';
import { plain } from '@/lib/line';
import { callWord, type VideoCall } from '@/lib/video';
import { ComingStep, type ComingFacts } from './Coming';
import { InsuranceStep } from './InsuranceStep';
import { Box, Do, field, Go, Line, More, Sure } from './step-parts';
import { btn, Chip, cx } from './ui';

export type FreeBed = { id: string; code: string; ward: string; room: string | null; fits: boolean | null; held: boolean | null };
/** What the database says can be done for this patient, by the kind of open thing (crm_private.side_more). */
export type Facts = {
  theatre?: { id: string; status: string; start: string; end: string; room: string; late: boolean; implant: boolean | null; emergency: boolean; bed: string | null; today: boolean; can: boolean; reasons: Reason[] | null };
  stay?: { id: string; status: string; bed: string | null; ward: string | null; accepted: boolean; arrived: string; day: number; goes_on: string | null; plan: string | null; needs: string | null; fit: boolean; can_admit: boolean; can_plan: boolean; can_fit: boolean }; beds?: FreeBed[] | null;
  home?: { id: string; admission: string; status: string; type?: string; planned_on: string | null; fit_at: string | null; target: number | null; can: boolean; can_fit: boolean; steps: { id: string; name: string; desk: string | null; status: string; due: string | null; started: boolean; done_at: string | null; after: string | null; mine: boolean }[] };
  order?: { id: string; status: string; taken_label: string | null; ready_label: string | null; urgency: string; place: string | null; critical: boolean; planned_on: string | null; taken_at: string | null; reported_at: string | null; booked?: string | null; next_step: string | null; note: string | null; fasting: boolean; in_bed: boolean; own: boolean; can_step: boolean; can_see: boolean; can_plan: boolean; can_cancel?: boolean }; reasons?: Reason[] | null;
  visit?: { id: string; status: string; token: number; video?: boolean; arrived: string; called: string | null; recalled?: string | null; /** Called and not there, since when. */ away?: string | null; advised: boolean; can: boolean; own: boolean; free: boolean; to_plan: number };
  insurance?: RequestFacts;
  chair?: { id: string; status: string; start: string; end: string; chair: string; chair_id: string; n: number; of: number; arrived: string | null; started: string | null; sure: boolean; note: string | null; today: boolean; late: boolean; over: boolean; later: number; can: boolean; /** Who sits on the booked chair now, and the chairs that are free now. */ taken?: string | null; seats?: { id: string; name: string }[] | null };
  check?: { id: string; status: string; on: string; time: string; price: number; payer: string | null; fasting: boolean | null; sure: boolean; arrived: string | null; tests: string | null; seen: string | null; today: boolean; can: boolean; can_see: boolean };
  appointment?: { id: string; at: string; confirmed: boolean; today: boolean; video: boolean; can: boolean; status?: string; /** By video: how far the call is, when it opens, and whom the link goes to. */ call?: VideoCall | null; opens_at?: string; can_link?: boolean; phone?: string | null; language?: string | null };
  /** An emergency on its way. */
  coming?: ComingFacts;
  /** Care at home: which visit is next, one that was missed and has no new day, and whether the last call is still to be made. */
  care?: { id: string; status: string; what: string; address: string; visits: number; every: number; start: string; note: string | null; done: number; visit: { id: string; n: number; on: string } | null; missed: { id: string; n: number; on: string; why: string | null } | null; call: boolean; can: boolean };
  /** A second opinion: the question, whom to give it to, and whether the reader is the doctor. */
  opinion?: { id: string; person: string; ref: string; status: string; question: string; told: string | null; speciality: string | null; doctor: string | null; since: string; papers: number | null; mine: boolean; can: boolean; doctors?: { id: string; name: string; speciality: string | null; same: boolean; open: number; hours: number | null }[] | null };
  case?: { id: string; planned_on: string | null; room: string | null; papers: { total: number; ok: number; late: number } | null; can_arrive: boolean; theatre: 'no' | 'booked' | 'open'; can_theatre: boolean; bed: string | null; can_bed: boolean };
};

/** Whether the box has something to show for this patient. */
export const hasStep = (m: Facts) => Boolean(m.coming || m.theatre || m.stay || m.home || m.order || m.visit || m.insurance || m.chair || m.check || m.care || (m.opinion && ['received', 'with_doctor'].includes(m.opinion.status) && (m.opinion.can || m.opinion.mine)) || (m.appointment?.today && m.appointment.can && !m.appointment.video) || videoTodo(m.appointment) || (m.case && (m.case.can_arrive || m.case.papers || (m.case.planned_on && ((m.case.theatre === 'open' && m.case.can_theatre) || (!m.case.bed && m.case.can_bed))))));

/** A video visit that is still to come: its link is made and sent, or the desk says that the doctor is in the call. */
const videoTodo = (a: Facts['appointment']): a is NonNullable<Facts['appointment']> => Boolean(a?.video && a.status === 'booked' && (a.can_link || (a.can && a.today)));

/** The next step where the patient is: theatre, bed, tests, OPD, going home, insurance. One tap where one tap is enough. */
export function StepBox({ m, papers, room, asked, alone, onDone }: { /** On the page of the appointment, where the link of a video visit is made in its own panel. */ alone?: boolean; m: Facts; /** The same panel asks the patient whether the day is right: another day and cancelling stand among the answers. */ asked?: boolean; /** The desk's papers stand in the panel too, with the theatre and the bed among them. */ papers?: boolean; /** On the page of the operation itself, where only the arrival is left to say. */ room?: boolean; onDone: () => void }) {
  if (m.coming) return <ComingStep c={m.coming} onDone={onDone} />;
  if (m.theatre) return <TheatreStep t={m.theatre} onDone={onDone} />;
  if (m.stay) return <StayStep s={m.stay} beds={m.beds ?? []} onDone={onDone} />;
  if (m.home) return <HomeStep h={m.home} onDone={onDone} />;
  if (m.order) return <TestStep o={m.order} reasons={m.reasons ?? []} onDone={onDone} />;
  if (m.visit) return <VisitStep v={m.visit} onDone={onDone} />;
  if (m.chair) return <ChairStep s={m.chair} asked={asked} onDone={onDone} />;
  if (m.care) return <CareStep c={m.care} onDone={onDone} />;
  if (m.opinion && ['received', 'with_doctor'].includes(m.opinion.status) && (m.opinion.can || m.opinion.mine)) return <OpinionStep o={m.opinion} onDone={onDone} />;
  if (m.check) return <CheckStep h={m.check} asked={asked} onDone={onDone} />;
  if (m.appointment?.today && m.appointment.can && !m.appointment.video) return <Box title="Appointment today" right={<span className="text-xs text-slate-600" data-keep-words>{clock(m.appointment.at)}</span>}><Do what="check_in" id={m.appointment.id} onDone={onDone}><Go>Patient is here: check in</Go></Do><More href={`/appointments/${m.appointment.id}`}>Change or cancel</More></Box>;
  if (videoTodo(m.appointment)) return <VideoStep a={m.appointment} alone={alone} onDone={onDone} />;
  if (m.insurance) return <InsuranceStep q={m.insurance} onDone={onDone} />;
  if (m.case && room) return m.case.can_arrive ? <Box title="Admission" right={<span className="text-xs text-slate-600" data-keep-words>{dayWord(m.case.planned_on)}</span>}><Arrived c={m.case} onDone={onDone} /></Box> : null;
  if (m.case) return <CaseStep c={m.case} papers={papers} onDone={onDone} />;
  return null;
}

/** A visit by video, for the desk: the link, whether the patient is in the call, and the step itself for a doctor who does not use the app. */
function VideoStep({ a, alone, onDone }: { a: NonNullable<Facts['appointment']>; alone?: boolean; onDone: () => void }) {
  const [had] = useState(Boolean(a.call?.made_at)); const [made, setMade] = useState(had); const w = callWord(a.call); const open = a.today && Date.now() >= Date.parse(a.opens_at ?? a.at); const form = <TeleconsultForm appointmentId={a.id} hasLink={Boolean(a.call?.made_at)} phone={a.phone ?? null} language={a.language ?? null} onMade={() => setMade(true)} onSent={onDone} />;
  return (
    <Box title="Video visit" right={<span className="text-xs text-slate-600" data-keep-words>{dayWord(a.at)}, {clock(a.at)}</span>}>
      <Line label="Call link" bad={!made}>{made ? 'Made' : 'Not made yet'}</Line>
      {a.call?.joined_at ? <Line label="Patient in the call since"><span data-keep-words>{clock(a.call.joined_at)}</span></Line> : a.call?.missed_at ? <Line label={w.word} bad><span data-keep-words>{clock(a.call.missed_at)}</span></Line> : null}
      {a.can_link && !alone ? <div className="mt-2">{form}</div> : null}
      {a.can && open ? <Do what="video" id={a.id} onDone={onDone} className="mt-2"><Go kind="plain">The doctor is in the call</Go></Do> : null}
      {a.can && a.today ? <Do what="check_in" id={a.id} onDone={onDone} className="mt-1.5"><Go kind="quiet">The patient came to the hospital: check in</Go></Do> : null}
      <More href={`/appointments/${a.id}`}>Change or cancel</More>
    </Box>
  );
}

function TheatreStep({ t, onDone }: { t: NonNullable<Facts['theatre']>; onDone: () => void }) {
  const next = otNextSteps(t.status)[0]; const why = next?.step === 'in_ot' && t.late;
  return (
    <Box title={t.room} right={<Chip tone={t.late ? 'bad' : t.status === 'booked' ? 'none' : 'good'}>{t.late ? 'Late' : OT_STATUS[t.status]}</Chip>}>
      <div className="space-y-0.5"><Line label="Booked time">{dayWord(t.start)}, {clock(t.start)}</Line><Line label="Bed" bad={!t.bed}>{t.bed ? <span data-keep-words>{t.bed}</span> : <span>Not admitted yet</span>}</Line>{t.implant !== null ? <Line label="Implant" bad={!t.implant}><span>{t.implant ? 'Here' : 'Not here yet'}</span></Line> : null}{t.emergency ? <Line label="Emergency" bad><span>Yes</span></Line> : null}</div>
      {t.can && t.implant === false ? <Do what="implant" id={t.id} onDone={onDone} className="mt-2"><Go name="step" value="here" kind="plain">The implant is here</Go></Do> : null}
      {t.can && t.today && next ? (
        <Do what="theatre" id={t.id} onDone={onDone} className="mt-2.5 space-y-2.5">{why ? <ReasonPick reasons={t.reasons ?? []} /> : null}<Go name="step" value={next.step}>{next.label}</Go></Do>
      ) : t.can && t.today && t.status === 'ended' ? (
        <Do what="theatre" id={t.id} onDone={onDone} className="mt-2.5"><input type="hidden" hidden name="step" value="out" /><p className="mb-1 text-xs font-medium text-slate-600">Patient out of theatre, to:</p><div className="grid grid-cols-3 gap-1.5">{Object.entries(OUT_TO).map(([k, l]) => <Go key={k} name="to" value={k} kind="plain">{l}</Go>)}</div></Do>) : null}
      <More href={`/ot/${t.id}`}>{t.can ? 'Time, team and implant' : 'Open the operation'}</More>
    </Box>
  );
}

function StayStep({ s, beds, onDone }: { s: NonNullable<Facts['stay']>; beds: FreeBed[]; onDone: () => void }) {
  const [all, setAll] = useState(false); const [plan, setPlan] = useState(false); const best = beds.find((b) => b.held) ?? beds.find((b) => b.fits) ?? null;
  if (s.status === 'arrived') return (
    <Box title="Needs a bed" right={<span className="text-xs text-slate-600"><span>here for</span> <span>{span(Date.now() - Date.parse(s.arrived))}</span></span>}>
      {s.needs ? <Line label="Room asked for">{s.needs}</Line> : null}
      {!s.can_admit ? null : beds.length === 0 ? <p className="mt-1.5 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950">No bed is free. Free one on the bed board first.</p> : (
        <Do what="give_bed" id={s.id} onDone={onDone} className="mt-2 space-y-2">
          {best ? <Go name="bed" value={best.id}><span>Admit to</span> <span data-keep-words>{best.code}</span>{best.held ? <span className="font-normal opacity-90">(kept)</span> : null}</Go> : null}
          {all || !best ? <div className="grid grid-cols-4 gap-1.5">{beds.filter((b) => b.id !== best?.id).map((b) => <Go key={b.id} name="bed" value={b.id} kind="plain" small><span data-keep-words title={`${b.ward}, ${b.room ?? ''}`}>{b.code}</span></Go>)}</div> : beds.length > 1 ? <button type="button" onClick={() => setAll(true)} className={cx(btn('quiet'), 'w-full')}><span>Another bed</span> ({beds.length - 1})</button> : null}
        </Do>)}
      <More href="/beds">Bed board</More>
    </Box>);
  return (
    <Box title={s.ward ?? 'In bed'} right={<span className="text-xs text-slate-600"><span>Day</span> <span data-keep-words>{s.day}</span></span>}>
      <Line label="Bed"><span data-keep-words>{s.bed ?? '–'}</span></Line><Line label={s.goes_on && daysFrom(s.goes_on) < 0 ? 'Was to go home' : 'Goes home'} bad={!s.goes_on || daysFrom(s.goes_on) < 0}>{s.goes_on ? dayWord(s.goes_on) : <span>No day fixed</span>}</Line>
      {s.plan ? <p className="mt-1.5 rounded-md bg-slate-50 px-2.5 py-2 text-grid" data-keep-words>{s.plan}</p> : <p className="mt-1.5 text-grid font-medium text-amber-800">No plan for today</p>}
      {/* Not in the ward yet: one step, and nothing beside it. */}
      {!s.accepted && s.can_admit ? <Do what="received" id={s.id} onDone={onDone} className="mt-2"><Go>Received in the ward</Go></Do> : plan ? (
        <Do what="plan" id={s.id} onDone={() => { setPlan(false); onDone(); }} className="mt-2 space-y-2.5"><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Plan for today</span><textarea name="note" required maxLength={500} rows={3} defaultValue={s.plan ?? ''} className={cx(fieldClass, 'py-1.5')} /></label><DayPick label="Goes home on" from="today" value={s.goes_on ?? undefined} /><Go>Save the plan</Go></Do>
      ) : <div className="mt-2 grid grid-cols-2 gap-1.5">{s.can_plan ? <button type="button" onClick={() => setPlan(true)} className={cx(btn(s.plan ? 'plain' : 'main', 'md'))}>{s.plan ? 'Change the plan' : 'Write the plan'}</button> : null}{s.can_fit && !s.fit ? <Do what="fit" id={s.id} onDone={onDone}><Go kind="plain">Fit to go home</Go></Do> : null}</div>}
      <More href={`/inpatients/${s.id}`}>Open the stay</More>
    </Box>
  );
}

function HomeStep({ h, onDone }: { h: NonNullable<Facts['home']>; onDone: () => void }) {
  const open = h.steps.filter((x) => x.status === 'pending'); const [skip, setSkip] = useState<string | null>(null); const [all, setAll] = useState(false); const shown = all ? h.steps : open; const past = h.steps.length - open.length;
  if (h.status === 'planned') return <Box title="Goes home soon" right={h.planned_on ? <span className="text-xs text-slate-600" data-keep-words>{dayWord(h.planned_on)}</span> : null}><p className="text-grid text-slate-600">The desks get their steps when the doctor says the patient is fit to go.</p>{h.can_fit ? <Do what="fit" id={h.admission} onDone={onDone} className="mt-2"><Go>Fit to go home</Go></Do> : null}<More href={`/inpatients/${h.admission}`}>Open the stay</More></Box>;
  return (
    <Box title={h.type === 'death' ? 'Last steps' : 'Going home'} right={h.fit_at ? <span className={cx('text-xs', h.target && Date.now() - Date.parse(h.fit_at) > h.target * 60_000 ? 'font-semibold text-red-700' : 'text-slate-600')}><span>{span(Date.now() - Date.parse(h.fit_at))}</span>{h.target ? <>, <span>planned</span> <span>{span(h.target * 60_000)}</span></> : null}</span> : null}>
      {past > 0 ? <button type="button" aria-expanded={all} onClick={() => setAll(!all)} className="mb-1 flex min-h-9 w-full items-center gap-2 text-left text-grid text-slate-600 xl:min-h-0"><span className="grid h-4 w-4 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span className="flex-1"><span data-keep-words>{past} / {h.steps.length}</span> <span>done</span></span><span className="text-xs font-medium text-teal-800 underline underline-offset-4">{all ? 'Hide' : 'Show'}</span></button> : null}
      <ul className="-mx-1">{shown.map((s) => {
        const due = s.status === 'pending' && s.started ? dueOf(s.due) : null;
        return (
          <li key={s.id} className="rounded px-1 py-1"><div className="flex items-center gap-2 text-grid"><span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full border', s.status === 'done' ? 'border-brand bg-brand text-white' : s.status === 'skipped' ? 'border-slate-300 bg-slate-200' : due?.tone === 'late' ? 'border-red-600 bg-red-100' : s.started ? 'border-amber-500 bg-amber-100' : 'border-slate-300')} aria-hidden>{s.status === 'done' ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span>
            <span className="min-w-0 flex-1"><span className={cx('block leading-snug', s.status === 'pending' ? 'font-medium' : 'text-slate-500')}>{s.name}</span><span className="block truncate text-tiny text-slate-500">{s.status === 'done' && s.done_at ? <span data-keep-words>{clock(s.done_at)}</span> : s.after ? <><span>waits for</span> <span>{s.after}</span></> : s.desk}{due?.tone === 'late' ? <span className="font-semibold text-red-700">, <span data-keep-words>{due.time}</span> <span>late</span></span> : null}</span></span>
            {s.status === 'pending' && s.started && h.can ? <><Do what="going" id={s.id} onDone={onDone}><input type="hidden" hidden name="step" value="done" /><Go small wide={false} kind={s.mine ? 'main' : 'plain'}>Done</Go></Do>{s.mine ? <button type="button" onClick={() => setSkip(skip === s.id ? null : s.id)} className="text-tiny text-slate-500 underline underline-offset-2">Not needed</button> : null}</> : null}</div>
            {skip === s.id ? <Do what="going" id={s.id} onDone={() => { setSkip(null); onDone(); }} className="mt-1.5 flex gap-1.5 pl-6"><input type="hidden" hidden name="step" value="skipped" /><input name="note" required maxLength={300} placeholder="Why is it not needed?" aria-label="Why is it not needed?" className="h-8 min-w-0 flex-1 rounded-md border border-slate-300 px-2 text-grid" /><Go small wide={false} kind="plain">Save</Go></Do> : null}
          </li>);
      })}</ul>
      {open.length === 0 && h.can ? <Do what="left" id={h.id} onDone={onDone} className="mt-2"><Go>{h.type === 'death' ? 'The family has left' : 'Patient has left'}</Go></Do> : null}
      <More href={`/inpatients/${h.admission}?part=home`}>Open the stay</More>
    </Box>
  );
}

const SEEN: [string, string, string][] = [['fine', 'All fine', 'The desk tells the patient.'], ['come_back', 'Come back to me', 'The call centre books the visit.'], ['surgery', 'Needs an operation', 'A counsellor takes the patient from here.'], ['call_now', 'Speak to them today', 'The desk calls the patient now.']];
function TestStep({ o, reasons, onDone }: { o: NonNullable<Facts['order']>; reasons: Reason[]; onDone: () => void }) {
  const [critical, setCritical] = useState(false); const [next, setNext] = useState(o.in_bed ? 'fine' : ''); const [plan, setPlan] = useState<'' | 'later' | 'declined'>(''); const [other, setOther] = useState(false); const out = o.place === 'outside';
  const urgent = o.critical ? <Chip tone="bad">Critical</Chip> : o.urgency !== 'routine' ? <Chip tone="warn">{o.urgency === 'stat' ? 'At once' : 'Urgent'}</Chip> : null;
  const planForm = <Do what="test_plan" id={o.id} onDone={onDone} className="space-y-2.5"><input type="hidden" hidden name="step" value={plan} />{plan === 'later' ? <DayPick label="Which day?" from="tomorrow" /> : <ReasonPick reasons={reasons} />}<div className="grid grid-cols-2 gap-1.5"><Go>Save</Go><button type="button" onClick={() => setPlan('')} className={btn('plain', 'md')}>Back</button></div></Do>;
  const say = (k: 'later' | 'declined', label: string) => <button type="button" onClick={() => setPlan(k)} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>{label}</button>;
  if (o.status === 'advised') return !o.can_plan ? null : (
    <Box title={out ? 'Doing it somewhere else' : 'Not done yet'} right={urgent}>
      {o.fasting ? <p className="mb-1.5 text-grid text-amber-800">Needs an empty stomach.</p> : null}
      {plan !== '' ? planForm : <Do what={out ? 'test' : 'test_plan'} id={o.id} onDone={onDone} className="grid grid-cols-2 gap-1.5"><Go name="step" value={out ? 'reported' : 'now'}>{out ? 'Report is here' : 'Patient is here'}</Go>{say('later', 'Another day')}{out ? null : <Go name="step" value="outside" kind="plain">Somewhere else</Go>}{say('declined', 'Does not want it')}</Do>}
    </Box>);
  if (o.status === 'ordered') return (
    <Box title="To do now" right={urgent}>
      {o.fasting ? <p className="mb-1.5 text-grid text-amber-800">Needs an empty stomach.</p> : null}
      {plan !== '' ? planForm : <>
        {o.can_step ? <Do what="test" id={o.id} onDone={onDone}><Go name="step" value="taken">{o.taken_label ?? 'Done'}</Go></Do> : <p className="text-grid text-slate-600">The test desk has it.</p>}
        {o.in_bed ? (o.can_cancel ? <Do what="test" id={o.id} onDone={onDone} className="mt-1.5"><Go name="step" value="cancelled" kind="plain">Not needed any more</Go></Do> : null) : o.can_plan ? <div className="mt-1.5 grid grid-cols-2 gap-1.5">{say('later', 'Another day')}{say('declined', 'Does not want it')}</div> : null}</>}
    </Box>);
  if (o.status === 'taken') return (
    <Box title="Waiting for the report" right={urgent ?? (o.taken_at ? <span className="text-xs text-slate-600">{span(Date.now() - Date.parse(o.taken_at))}</span> : null)}>
      {!o.can_step ? <p className="text-grid text-slate-600">The test desk has it.</p> : <Do what="test" id={o.id} onDone={onDone} className="space-y-1.5"><label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name="critical" value="yes" checked={critical} onChange={(e) => setCritical(e.target.checked)} className="h-4 w-4" /><span>Critical: the doctor must know now</span></label><Go name="step" value="reported">{o.ready_label ?? 'Report ready'}</Go></Do>}
      {o.can_step && o.taken_at && Date.now() - Date.parse(o.taken_at) < 29 * 60_000 ? <Do what="test" id={o.id} onDone={onDone} className="mt-1.5"><Go name="step" value="undo" kind="quiet">Not done after all</Go></Do> : null}
    </Box>);
  if (o.status === 'reported') return (
    <Box title={o.own ? 'You have the report. What is next?' : 'The doctor has to see the report'} right={urgent}>
      {!o.can_see ? <p className="text-grid text-slate-600">It is on the doctor’s list{o.reported_at ? <> <span>since</span> <span data-keep-words>{dayWord(o.reported_at)}, {clock(o.reported_at)}</span></> : null}.</p> : (
        <Do what="test_seen" id={o.id} onDone={onDone} className="space-y-2"><input type="hidden" hidden name="step" value={next} />
          {o.in_bed ? null : <div className="grid grid-cols-2 gap-1.5">{SEEN.map(([k, l]) => <button key={k} type="button" aria-pressed={next === k} onClick={() => setNext(k)} className={cx(btn(next === k ? 'main' : 'plain', 'md'), 'max-lg:h-11')}>{l}</button>)}</div>}
          {next === 'come_back' && o.booked && !other ? <div className="rounded-md bg-teal-50 px-2.5 py-2 text-grid text-teal-900"><p><span>The patient already comes to you on</span> <b className="font-semibold" data-keep-words>{dayWord(o.booked)}, {clock(o.booked)}</b></p><button type="button" onClick={() => setOther(true)} className="mt-0.5 font-medium underline underline-offset-4">See the patient earlier</button></div>
            : next === 'come_back' ? <DayPick label="When?" from="tomorrow" quick={o.booked ? undefined : [{ label: 'In 1 week', days: 7 }, { label: 'In 2 weeks', days: 14 }, { label: 'In 1 month', days: 30 }]} /> : null}{next === 'surgery' ? <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Which operation or treatment?</span><input name="what" required maxLength={200} className={fieldClass} /></label> : null}
          {next ? <><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Note for the desk</span><input name="note" maxLength={300} className={fieldClass} /></label><Go>{o.in_bed ? (o.own ? 'I have seen it' : 'The doctor has seen it') : 'Save'}</Go><p className="text-xs text-slate-600">{o.in_bed ? 'The ward sees it.' : next === 'come_back' && o.booked && !other ? 'That visit is used. The report to discuss is written on it.' : SEEN.find((x) => x[0] === next)?.[2]}</p></> : null}
        </Do>)}
    </Box>);
  if (o.status === 'seen') return <Box title="The doctor has seen it" right={urgent}><p className="flex gap-2 text-grid"><ClipboardCheck className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-hidden /><span><b className="font-semibold">{SEEN.find((x) => x[0] === o.next_step)?.[1] ?? 'All fine'}</b>{o.note ? <span data-keep-words>. {o.note}</span> : null}</span></p></Box>;
  return null;
}

/** Another day or another time for a health check. The hour stays as it is unless it is changed. */
function MoveTo({ id, at, onDone, onBack }: { id: string; at: string; onDone: () => void; onBack: () => void }) {
  return (
    <Do what="check_move" id={id} onDone={onDone} className="mt-2 space-y-2.5"><DayPick label="Which day?" from="today" />
      <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">At what time?</span><input name="at" type="time" required defaultValue={at} className={field} /></label>
      <div className="grid grid-cols-2 gap-1.5"><Go>Save</Go><button type="button" onClick={onBack} className={PLAIN}>Back</button></div></Do>
  );
}
const PLAIN = cx(btn('plain', 'md'), 'max-lg:h-11');

/** A patient in the day-care: here, in the chair, done. Another day is picked with the day of all chairs in view. */
function ChairStep({ s, asked, onDone }: { s: NonNullable<Facts['chair']>; asked?: boolean; onDone: () => void }) {
  const [part, setPart] = useState<'' | 'cancel'>(''); const booked = s.status === 'booked'; const done = () => { setPart(''); onDone(); };
  return (
    <Box title="Day-care" right={<Chip tone={s.late || s.over ? 'bad' : booked ? 'none' : 'good'}>{s.late ? 'Late' : s.over ? 'Over its time' : DAYCARE_STATUS[s.status]?.label ?? 'Closed'}</Chip>}>
      <div className="space-y-0.5"><Line label="Chair"><span data-keep-words>{s.chair}</span></Line><Line label="Time"><span data-keep-words>{dayWord(s.start)}, {clock(s.start)} – {clock(s.end)}</span></Line>
        {s.of > 1 ? <Line label="Session"><span data-keep-words>{s.n} / {s.of}</span></Line> : null}{booked && !s.today ? <Line label="Patient confirmed">{s.sure ? 'Yes' : 'Not yet'}</Line> : null}{s.status === 'arrived' && s.arrived ? <Line label="Waiting for" bad={Date.now() - Date.parse(s.arrived) > 30 * 60_000}><span data-keep-words>{span(Date.now() - Date.parse(s.arrived))}</span></Line> : null}</div>
      {!s.can ? null : part === 'cancel' ? (
        <Do what="session" id={s.id} onDone={done} className="mt-2 space-y-2"><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Why is it cancelled?</span><input name="note" required maxLength={300} className={field} /></label>
          <Go name="step" value="cancel" kind="plain">Cancel this session</Go>{s.later > 0 ? <Go name="step" value="cancel_rest" kind="plain"><span>Stop the course</span> <span className="font-normal" data-keep-words>({s.later + 1})</span></Go> : null}
          <p className="text-xs text-slate-600">A cancelled session is given a new day by the front desk. A stopped course is over.</p><button type="button" onClick={() => setPart('')} className={cx(btn('quiet'), 'w-full')}>Back</button></Do>
      ) : (
        <div className="mt-2 space-y-1.5">
          {booked && s.today ? <Do what="session" id={s.id} onDone={done} className="space-y-1.5"><Go name="step" value="arrived">Patient is here</Go><div className={cx('grid gap-1.5', !s.taken && 'grid-cols-2')}>{s.taken ? null : <Go name="step" value="in_chair" kind="plain">Already in the chair</Go>}<Go name="step" value="no_show" kind="plain">Did not come</Go></div></Do> : null}
          {s.status === 'arrived' ? <>{s.taken ? <p className="rounded-md bg-amber-50 px-2.5 py-1.5 text-grid text-amber-950"><span data-keep-words>{s.chair}</span> <span>is still taken</span>{s.taken !== '-' ? <>: <span data-keep-words>{s.taken}</span></> : null}</p> : null}
            {(s.seats ?? []).length > 0 ? <Do what="seat" id={s.id} onDone={done} className="space-y-1.5"><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">On which chair?</span><select name="chair" defaultValue={s.seats![0].id} className={field} data-keep-words>{s.seats!.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label><Go>In the chair now</Go></Do> : <p className="text-grid text-slate-600">No chair is free now.</p>}
            <Do what="session" id={s.id} onDone={done}><Go name="step" value="undo" kind="plain">Not here after all</Go></Do></> : null}
          {s.status === 'in_chair' ? <Do what="session" id={s.id} onDone={done}><Go name="step" value="done">Done, goes home</Go></Do> : null}
          {booked && !asked ? <div className="grid grid-cols-2 gap-1.5"><Link href={`/daycare/new?move=${s.id}`} className={PLAIN}>Another day</Link><button type="button" onClick={() => setPart('cancel')} className={PLAIN}>Cancel</button></div> : null}
        </div>)}
      <More href={`/daycare/${s.id}`}>{s.of > 1 ? 'The whole course' : 'Open the session'}</More>
    </Box>
  );
}

const CHECKS: ['arrived' | 'tests' | 'seen' | 'done', string][] = [['arrived', 'Patient is here'], ['tests', 'All tests are done'], ['seen', 'The doctor has seen the report'], ['done', 'The patient has the report']];
/** A health check: here, tests done, seen by the doctor, report given. The report given is what brings the patient back next year. */
function CheckStep({ h, asked, onDone }: { h: NonNullable<Facts['check']>; asked?: boolean; onDone: () => void }) {
  const [part, setPart] = useState<'' | 'move' | 'cancel'>(''); const booked = h.status === 'booked'; const done = () => { setPart(''); onDone(); }; const times: Record<string, string | null> = { arrived: h.arrived, tests: h.tests, seen: h.seen, done: null };
  return (
    <Box title="Health check" right={<Chip tone={booked ? 'none' : 'good'}>{HC_STATUS[h.status]?.label ?? 'Closed'}</Chip>}>
      <div className="space-y-0.5"><Line label="Comes at"><span data-keep-words>{dayWord(h.on)}, {clock(`${h.on}T${h.time}:00+05:30`)}</span></Line><Line label="Price"><span data-keep-words>{formatRupees(h.price)}</span></Line>{h.payer ? <Line label="Paid by"><span data-keep-words>{h.payer}</span></Line> : null}{booked && !h.today ? <Line label="Patient confirmed">{h.sure ? 'Yes' : 'Not yet'}</Line> : null}</div>
      {booked && h.fasting ? <p className="mt-1.5 text-grid text-amber-800">Needs an empty stomach.</p> : null}
      {booked ? null : <ol className="mt-2 space-y-1">{CHECKS.map(([k, l]) => <li key={k} className="flex items-center gap-2 text-grid"><span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full border', times[k] ? 'border-brand bg-brand text-white' : 'border-slate-300')} aria-hidden>{times[k] ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span><span className={cx('min-w-0 flex-1', times[k] ? 'text-slate-600' : 'font-medium')}>{l}</span>{times[k] ? <span className="text-xs tabular-nums text-slate-500" data-keep-words>{dayWord(times[k] as string) === 'today' ? clock(times[k] as string) : dayWord(times[k] as string)}</span> : null}</li>)}</ol>}
      {part === 'move' ? <MoveTo id={h.id} at={h.time} onDone={done} onBack={() => setPart('')} /> : part === 'cancel' ? (
        <Do what="check" id={h.id} onDone={done} className="mt-2 space-y-2"><input type="hidden" hidden name="step" value="cancel" /><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Why is it cancelled?</span><input name="note" required maxLength={300} className={field} /></label><div className="grid grid-cols-2 gap-1.5"><Go>Cancel the check</Go><button type="button" onClick={() => setPart('')} className={PLAIN}>Back</button></div></Do>
      ) : (
        <div className="mt-2.5 space-y-1.5">
          {booked && h.today && h.can ? <Do what="check" id={h.id} onDone={done} className="grid grid-cols-2 gap-1.5"><Go name="step" value="arrived">Patient is here</Go><Go name="step" value="no_show" kind="plain">Did not come</Go></Do> : null}
          {h.status === 'arrived' && h.can ? <Do what="check" id={h.id} onDone={done} className="space-y-1.5"><Go name="step" value="tests_done">All tests are done</Go><Go name="step" value="undo" kind="plain">Not here after all</Go></Do> : null}
          {h.status === 'tests_done' && (h.can || h.can_see) ? <Do what="check" id={h.id} onDone={done} className="space-y-1.5">{h.can ? <Go name="step" value="done">The patient has the report</Go> : null}<Go name="step" value="reviewed" kind={h.can ? 'plain' : 'main'}>The doctor has seen the report</Go></Do> : null}
          {h.status === 'reviewed' && h.can ? <Do what="check" id={h.id} onDone={done}><Go name="step" value="done">The patient has the report</Go></Do> : null}
          {booked && h.can && !asked ? <div className="grid grid-cols-2 gap-1.5"><button type="button" onClick={() => setPart('move')} className={PLAIN}>Another day</button><button type="button" onClick={() => setPart('cancel')} className={PLAIN}>Cancel</button></div> : null}
        </div>)}
      <More href={`/health-checks/${h.id}`}>What is checked</More>
    </Box>
  );
}

/** Care at home: take the request, write down each visit, give a missed one another day, and ask at the end how it went. */
function CareStep({ c, onDone }: { c: NonNullable<Facts['care']>; onDone: () => void }) {
  const [part, setPart] = useState<'' | 'missed' | 'move' | 'again' | 'cancel'>(''); const done = () => { setPart(''); onDone(); }; const v = c.visit; const days = v ? daysFrom(v.on) : 0; const back = <button type="button" onClick={() => setPart('')} className={PLAIN}>Back</button>;
  return (
    <Box title="Care at home" right={<Chip tone={c.status === 'requested' || (v && days < 0) ? 'warn' : 'good'}>{c.status === 'requested' ? 'To accept' : v && days < 0 ? 'Visit late' : c.call ? 'All visits over' : 'Going on'}</Chip>}>
      <div className="space-y-0.5"><Line label="Care"><span data-keep-words>{c.what}</span></Line><Line label="Where"><span data-keep-words>{c.address}</span></Line>
        {c.status === 'requested' ? <Line label="Visits"><span data-keep-words>{c.visits}</span>{c.every > 1 ? <>, <span>every</span> <span data-keep-words>{c.every}</span> <span>days</span></> : c.visits > 1 ? <>, <span>every day</span></> : null}, <span>from</span> <span data-keep-words>{dayWord(c.start)}</span></Line> : <Line label="Visits done"><span data-keep-words>{c.done} / {c.visits}</span></Line>}
        {v ? <Line label="Next visit" bad={days < 0}><span data-keep-words>{dayWord(v.on)}</span></Line> : null}{c.note ? <Line label="Note"><span data-keep-words>{c.note}</span></Line> : null}</div>
      {!c.can ? null : c.status === 'requested' ? (part === 'cancel' ? (
        <Do what="care" id={c.id} onDone={done} className="mt-2 space-y-2"><input type="hidden" hidden name="step" value="cancel" /><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Why is it not needed?</span><input name="note" required maxLength={300} className={field} /></label><div className="grid grid-cols-2 gap-1.5"><Go>Cancel it</Go>{back}</div></Do>
      ) : <div className="mt-2.5 space-y-1.5"><Do what="care" id={c.id} onDone={done}><Go name="step" value="accept">Accept and plan the visits</Go></Do><button type="button" onClick={() => setPart('cancel')} className={cx(PLAIN, 'w-full')}>It is not needed</button></div>
      ) : (<>
        {c.missed && part === '' ? <div className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-900"><p><span>The visit on</span> <span data-keep-words>{dayMonth(c.missed.on)}</span> <span>was missed and has no new day.</span>{c.missed.why ? <span className="block text-xs" data-keep-words>{c.missed.why}</span> : null}</p><button type="button" onClick={() => setPart('again')} className={cx(btn(), 'mt-1.5')}>Give it another day</button></div> : null}
        {part === 'again' && c.missed ? <Do what="care_visit" id={c.missed.id} onDone={done} className="mt-2 space-y-2.5"><input type="hidden" hidden name="step" value="again" /><DayPick label="Which day?" from="today" /><div className="grid grid-cols-2 gap-1.5"><Go>Save</Go>{back}</div></Do>
          : c.call ? <Do what="care_call" id={c.id} onDone={done} className="mt-2 space-y-2"><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">What did the patient say?</span><textarea name="note" rows={2} maxLength={300} className={cx(field, 'h-auto py-2 xl:h-auto')} /></label><div className="grid grid-cols-2 gap-1.5"><Go name="step" value="fine">All fine</Go><Go name="step" value="problem" kind="plain">There is a problem</Go></div></Do>
          : part === 'move' && v ? <Do what="care_visit" id={v.id} onDone={done} className="mt-2 space-y-2.5"><input type="hidden" hidden name="step" value="move" /><DayPick label="Which day?" from="today" /><div className="grid grid-cols-2 gap-1.5"><Go>Save</Go>{back}</div></Do>
          : part === 'missed' && v ? <Do what="care_visit" id={v.id} onDone={done} className="mt-2 space-y-2.5"><input type="hidden" hidden name="step" value="missed" /><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Why was it missed?</span><input name="note" required maxLength={300} className={field} /></label><DayPick label="On which day instead?" from="today" /><div className="grid grid-cols-2 gap-1.5"><Go>Save</Go>{back}</div></Do>
          : v ? <div className="mt-2.5 space-y-1.5">{days <= 0 ? <Do what="care_visit" id={v.id} onDone={done} className="space-y-1.5"><input name="note" maxLength={300} aria-label="What the nurse or therapist found" placeholder="What the nurse or therapist found" className={field} /><Go name="step" value="done">The visit is done</Go></Do> : null}
            <div className="grid grid-cols-2 gap-1.5">{days <= 0 ? <button type="button" onClick={() => setPart('missed')} className={PLAIN}>It was missed</button> : null}<button type="button" onClick={() => setPart('move')} className={PLAIN}>Another day</button></div></div> : null}</>)}
      <More href={`/home-care/${c.id}`}>All visits</More>
    </Box>
  );
}

/** A second opinion: to a doctor of that speciality, or written down by the doctor. Telling the patient is a call, with the answers of a call. */
function OpinionStep({ o, onDone }: { o: NonNullable<Facts['opinion']>; onDone: () => void }) {
  const [part, setPart] = useState<'' | 'give' | 'write' | 'cancel'>(o.status === 'received' ? 'give' : o.mine ? 'write' : ''); const best = (o.doctors ?? []).slice(0, 4); const [who, setWho] = useState(best[0]?.id ?? ''); const [advice, setAdvice] = useState(''); const [all, setAll] = useState(false); const rest = (o.doctors ?? []).slice(4);
  const back = <button type="button" onClick={() => setPart('')} className={PLAIN}>Back</button>; const row = 'flex min-h-11 w-full items-center gap-2 rounded-md border px-2.5 py-1 text-left text-grid xl:min-h-9';
  return (
    <Box title="Second opinion" right={<Chip tone={o.status === 'received' ? 'warn' : 'none'}>{o.status === 'received' ? 'Needs a doctor' : 'With the doctor'}</Chip>}>
      <p className="rounded-md bg-slate-50 px-2.5 py-2 text-grid leading-snug" data-keep-words>{o.question}</p>
      <div className="mt-1.5 space-y-0.5">{o.told ? <Line label="Told elsewhere"><span data-keep-words>{o.told}</span></Line> : null}<Line label="Speciality">{o.speciality ? <span>{o.speciality}</span> : <span>Not sure</span>}</Line>{o.status === 'with_doctor' ? <Line label="Doctor"><span data-keep-words>{plain(o.doctor)}</span></Line> : null}
        {o.papers !== null ? <Line label="Reports" bad={o.papers === 0}>{o.papers === 0 ? <span>None yet</span> : <Link href={`/people/${o.person}?tab=papers`} className="font-medium text-teal-800 underline underline-offset-2"><span data-keep-words>{o.papers}</span> <span>to read</span></Link>}</Line> : null}</div>
      {part === 'give' && o.can ? (best.length === 0 ? <p className="mt-2 rounded-md bg-amber-50 px-2.5 py-2 text-grid text-amber-950">No doctor is set up at this hospital.</p> : (
        <Do what="opinion" id={o.id} onDone={onDone} className="mt-2.5 space-y-2"><input type="hidden" hidden name="step" value="assign" /><input type="hidden" hidden name="chair" value={who} />
          <div role="group" aria-label="Which doctor?" className="space-y-1">{best.map((d, i) => <button key={d.id} type="button" aria-pressed={who === d.id} onClick={() => setWho(d.id)} className={cx(row, who === d.id ? 'border-brand bg-teal-50' : 'border-slate-300 bg-white hover:border-brand')}><span className="min-w-0 flex-1"><span className="block truncate font-semibold" data-keep-words>{plain(d.name)}</span><span className="block text-xs text-slate-600"><span>{d.speciality}</span>, <span data-keep-words>{d.open}</span> <span>waiting</span>{d.hours !== null ? <>, <span>answers in</span> <span data-keep-words>{d.hours < 48 ? d.hours : Math.round(d.hours / 24)}</span> <span>{d.hours < 48 ? 'h' : 'days'}</span></> : null}</span></span>{i === 0 && d.same ? <Chip tone="info">Fits best</Chip> : null}</button>)}</div>
          {rest.length > 0 ? (all ? <select value={rest.some((d) => d.id === who) ? who : ''} onChange={(e) => setWho(e.target.value || best[0].id)} aria-label="Another doctor" className={field} data-keep-words><option value="">Another doctor</option>{rest.map((d) => <option key={d.id} value={d.id}>{plain(d.name)}{d.speciality ? `, ${d.speciality}` : ''}</option>)}</select> : <button type="button" onClick={() => setAll(true)} className={cx(btn('quiet'), 'w-full')}><span>Another doctor</span> ({rest.length})</button>) : null}
          <Go>Give to this doctor</Go>{o.status === 'with_doctor' ? <div>{back}</div> : null}</Do>)
      ) : part === 'write' && (o.mine || o.can) ? (
        <Do what="opinion" id={o.id} onDone={onDone} className="mt-2.5 space-y-2.5"><input type="hidden" hidden name="step" value="opinion" /><input type="hidden" hidden name="to" value={advice} />
          <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">{o.mine ? 'Your opinion, in words the patient understands' : 'What the doctor said'}</span><textarea name="text" required minLength={10} maxLength={4000} rows={5} className={cx(field, 'h-auto py-2 xl:h-auto')} /></label>
          <div role="group" aria-label="What is advised?"><span className="mb-1 block text-xs font-medium text-slate-600">What is advised?</span><div className="space-y-1">{Object.entries(OPINION_ADVICE).map(([k, l]) => <button key={k} type="button" aria-pressed={advice === k} onClick={() => setAdvice(k)} className={cx(row, advice === k ? 'border-brand bg-brand font-semibold text-white' : 'border-slate-300 bg-white hover:border-brand')}>{l}</button>)}</div></div>
          <Go>Save the opinion</Go>{o.can && !o.mine ? <div>{back}</div> : null}</Do>
      ) : part === 'cancel' ? (
        <Do what="opinion" id={o.id} onDone={onDone} className="mt-2.5 space-y-2"><input type="hidden" hidden name="step" value="cancel" /><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Why is it not needed?</span><input name="note" required maxLength={300} className={field} /></label><div className="grid grid-cols-2 gap-1.5"><Go>Cancel it</Go>{back}</div></Do>
      ) : <div className="mt-2.5 space-y-1.5">{o.can || o.mine ? <button type="button" onClick={() => setPart('write')} className={cx(btn('main', 'md'), 'w-full max-lg:h-11')}>Write what the doctor said</button> : null}{o.can ? <button type="button" onClick={() => setPart('give')} className={cx(PLAIN, 'w-full')}>Give it to another doctor</button> : null}</div>}
      {o.can && part !== 'cancel' ? <button type="button" onClick={() => setPart('cancel')} className={cx(btn('quiet'), 'mt-1.5 w-full')}>It is not needed</button> : null}
      <More href={`/opinions/${o.id}`}>Open the request</More>
    </Box>
  );
}

/** What the front desk still has to ask: without age and sex the doctor and the lab work blind. Shows only while something is missing. */
export function Basics({ person, onDone }: { person: { id: string; age: number | null; sex: string | null }; onDone: () => void }) {
  const [sex, setSex] = useState('');
  return (
    <Box title="Ask and fill in" right={<Chip tone="warn"><span>Missing on the record</span></Chip>}>
      <Do what="basics" id={person.id} onDone={onDone} className="flex flex-wrap items-end gap-2">
        {person.age === null ? <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Age</span><input name="age" type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className="h-11 w-20 rounded-md border border-slate-300 px-2.5 text-base xl:h-9 xl:text-grid" /></label> : null}
        {person.sex === null ? <div role="group" aria-label="Man or woman"><span className="mb-1 block text-xs font-medium text-slate-600">Man or woman</span><input type="hidden" hidden name="gender" value={sex} /><div className="flex gap-1.5">{[['male', 'Man'], ['female', 'Woman'], ['other', 'Other']].map(([k, l]) => <button key={k} type="button" aria-pressed={sex === k} onClick={() => setSex(k)} className={cx(btn('plain', 'md'), 'px-2.5', sex === k && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></div> : null}
        <Go wide={false} kind="plain">Save</Go>
      </Do>
    </Box>
  );
}

function VisitStep({ v, onDone }: { v: NonNullable<Facts['visit']>; onDone: () => void }) {
  const waiting = v.status === 'waiting' || v.status === 'vitals_done'; if (v.video && (waiting || v.status === 'in_consult')) return <VideoVisit v={v} waiting={waiting} onDone={onDone} />;
  return (
    <Box title={waiting ? (v.away ? 'Called, and not there' : 'Waiting') : v.status === 'in_consult' ? 'With the doctor' : 'Before leaving'} right={v.video ? <Chip><span>Video visit</span></Chip> : <span className="text-xs text-slate-600"><span>Token</span> <b className="text-grid font-semibold text-slate-900" data-keep-words>{v.token}</b></span>}>
      <Line label={v.video ? 'In the call' : 'Came'}>{clock(v.arrived)}</Line>{v.called ? <Line label="Called in">{clock(v.called)}{v.recalled ? <>, <span>again</span> {clock(v.recalled)}</> : null}</Line> : null}{waiting && v.away ? <Line label="Called at" bad>{clock(v.away)}</Line> : null}
      <div className="mt-2 space-y-1.5">
        {waiting && (v.own || v.can) ? <Do what="visit" id={v.id} onDone={onDone} className="grid grid-cols-2 gap-1.5">{v.away && v.can ? <Go name="step" value="here_again">Is here now</Go> : null}<Go name="step" value="called_in" kind={v.away && v.can ? 'plain' : 'main'}>{v.free || !v.own ? 'Call in' : 'Call in next'}</Go>{v.can && v.status === 'waiting' && !v.away ? <Go name="step" value="vitals_done" kind="plain">Vitals taken</Go> : null}</Do> : null}
        {waiting && v.can ? <Sure action={stepHere} fields={{ do: 'visit', id: v.id, step: 'left_unseen' }} onDone={onDone} ask="The visit is closed, and the call centre calls the patient today with a new time." yes="Yes, the patient has left" className={cx(btn('quiet', 'md'), 'w-full')}>Left without seeing the doctor</Sure> : null}
        {v.status === 'in_consult' ? <><Link href={`/opd/${v.id}`} className={cx(btn('main', 'md'), 'w-full')}><span>{v.own ? 'Write the advice' : 'Open the visit'}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>{!v.advised && (v.own || v.can) ? <Do what="visit" id={v.id} onDone={onDone} className="grid grid-cols-2 gap-1.5"><Go name="step" value="called_again" kind="plain">Call again</Go><Go name="step" value="not_here" kind="plain">Not here</Go></Do> : null}</> : null}
        {v.status === 'consult_done' ? v.to_plan > 0 || !v.advised ? <Link href={`/opd/${v.id}`} className={cx(btn('main', 'md'), 'w-full')}><span>{v.advised ? 'Plan tests and visits' : 'Write what the doctor advised'}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : v.can ? <Do what="visit_done" id={v.id} onDone={onDone}><Go>Patient can go</Go></Do> : null : null}
      </div>
      {v.status === 'consult_done' && v.to_plan > 0 ? <p className="mt-1.5 text-xs text-amber-800"><span data-keep-words>{v.to_plan}</span> <span>advised without a day yet</span></p> : null}
      {waiting ? <More href={`/opd/${v.id}`}>Open the visit</More> : null}
    </Box>
  );
}

/** A video visit that is going on, or, in the evening, one that nobody has written down. */
function VideoVisit({ v, waiting, onDone }: { v: NonNullable<Facts['visit']>; waiting: boolean; onDone: () => void }) {
  return (
    <Box title={waiting ? 'What came of the video call?' : 'In the video call'} right={<Chip tone={waiting ? 'warn' : 'good'}><span>Video visit</span></Chip>}>
      <Line label={waiting ? 'The patient was in the call at' : 'Since'}><span data-keep-words>{clock(v.called ?? v.arrived)}</span></Line>
      <div className="mt-2 space-y-1.5"><Link href={`/opd/${v.id}`} className={cx(btn('main', 'md'), 'w-full')}><span>{v.own ? 'Write the advice' : 'Write what the doctor advised'}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link>
        {waiting && v.can ? <Sure action={stepHere} fields={{ do: 'visit', id: v.id, step: 'left_unseen' }} onDone={onDone} ask="The visit is closed, and the call centre calls the patient today with a new time." yes="Yes, they did not speak" className={cx(btn('quiet', 'md'), 'w-full')}>The doctor was not in the call</Sure> : null}
        {!waiting && !v.advised && (v.own || v.can) ? <Do what="visit" id={v.id} onDone={onDone}><Go name="step" value="not_here" kind="plain">Not in the call</Go></Do> : null}</div>
    </Box>
  );
}

/** The patient stands at the desk: on the planned day, or a day or two before it. */
const Arrived = ({ c, onDone }: { c: NonNullable<Facts['case']>; onDone: () => void }) => { const early = Boolean(c.planned_on && daysFrom(c.planned_on) > 0); return <Do what="arrived" id={c.id} onDone={onDone}><Go kind={early ? 'plain' : 'main'}>{early ? 'The patient is here already' : 'Patient has arrived'}</Go></Do>; };
function CaseStep({ c, papers, onDone }: { c: NonNullable<Facts['case']>; papers?: boolean; onDone: () => void }) {
  const todo = papers ? [] : [c.theatre === 'open' && c.planned_on && c.can_theatre ? { href: `/ot/new?patient=c:${c.id}`, label: 'Book the theatre' } : null, !c.bed && c.planned_on && c.can_bed ? { href: `/beds/keep/${c.id}`, label: 'Keep a bed' } : null].filter(Boolean) as { href: string; label: string }[];
  if (!c.can_arrive && todo.length === 0 && !c.papers) return null;
  return (
    <Box title="Admission" right={c.planned_on ? <span className="text-xs text-slate-600" data-keep-words>{dayWord(c.planned_on)}</span> : null}>
      {c.room ? <Line label="Room asked for">{c.room}</Line> : null}{c.bed ? <Line label="Bed kept"><span data-keep-words>{c.bed}</span></Line> : null}{c.papers ? <Line label="Papers ready" bad={c.papers.late > 0}><span data-keep-words>{c.papers.ok} / {c.papers.total}</span></Line> : null}
      {c.can_arrive ? <div className="mt-2"><Arrived c={c} onDone={onDone} /></div> : null}
      {todo.map((t) => <Link key={t.href} href={t.href} className={cx(btn('plain', 'md'), 'mt-2 w-full')}>{t.label}</Link>)}
      <More href={`/cases/${c.id}`}>Cost, papers and dates</More>
    </Box>
  );
}

/** One step as a button outside the panel, on a board. */
export function StepForm({ what, id, fields, children, onDone, className, big, quiet }: { what: string; id: string; fields: Record<string, string>; children: React.ReactNode; onDone: () => void; className?: string; big?: boolean; quiet?: boolean }) {
  return <Do what={what} id={id} onDone={onDone} className={className}>{Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" hidden name={k} value={v} />)}<Go small={!big} wide={Boolean(big)} kind={quiet ? 'plain' : 'main'}>{children}</Go></Do>;
}
