import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { DayWords, RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { NothingNow, StepAside, StepLink, WhyAside } from '@/components/hq/StepAside';
import { Chip, Panel, PanelHead } from '@/components/hq/ui';
import { beside } from '@/lib/beside';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { cameFor, followupSaid } from '@/lib/followups';
import { plain } from '@/lib/line';
import type { LineStop } from '@/lib/patient-chart';
import { mayOpen } from '@/lib/rights';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { FollowupForm } from '../FollowupForm';
import { OutcomeForm, type OutcomeQuestion } from '../OutcomeForm';
import { OutcomeLinkForm } from '../OutcomeLinkForm';

type Row = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_id: string | null; consultant_name: string | null; title: string; kind: string; step_code: string; due_on: string;
  status: string; outcome: string | null; attempts: number; red_flag: boolean; note: string | null; visit_on: string | null; done_at: string | null; discharged_at: string | null; is_training: boolean;
};
type Other = { id: string; title: string; kind: string; due_on: string; status: string; outcome: string | null; visit_on: string | null; done_at: string | null };
/** The day of a visit that took place, else the day it is asked for. */
const dayOf = (r: Other): string => (cameFor(r) ? r.visit_on as string : r.due_on);
type Scored = { score: number; answers: Record<string, number | boolean>; taken_by_name: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const toneOf = (r: { status: string; outcome: string | null; due_on: string }) => (r.status === 'missed' || r.outcome === 'concern' || (r.status === 'due' && daysFrom(r.due_on) < 0) ? 'bad' : r.status === 'done' ? 'good' : 'none') as 'bad' | 'good' | 'none';

/** One follow-up after going home: the call or the questions, what was said, and where it stands in the plan of this patient. */
export default async function FollowupPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('followup.view') || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: ts }, by] = await Promise.all([
    crm.from('followup_live').select('id, centre_id, person_id, full_name, health1_id, consultant_id, consultant_name, title, kind, step_code, due_on, status, outcome, attempts, red_flag, note, visit_on, done_at, discharged_at, is_training').eq('id', params.id).maybeSingle(),
    crm.from('task_live').select('id, due_at, colour').eq('subject_type', 'followup').eq('subject_id', params.id).eq('status', 'open').order('due_at').limit(1),
    beside('followup', params.id),
    crm.rpc('log_read', { p_table: 'followup_task', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const f = data as Row | null;
  if (!f) notFound();
  // A day 90, 180 or 365 follow-up carries the code of its questions in its step code.
  const code = f.step_code.startsWith('OUTCOMEQ:') ? f.step_code.split(':')[1] : null;
  const [{ data: others }, { data: qs }, { data: sc }] = await Promise.all([
    crm.from('followup_live').select('id, title, kind, due_on, status, outcome, visit_on, done_at').eq('person_id', f.person_id).order('due_on').limit(40),
    code ? crm.from('outcome_question').select('code, label, kind, questionnaire:questionnaire_id!inner(code)').eq('questionnaire.code', code).eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    code ? crm.from('outcome_score_live').select('score, answers, taken_by_name').eq('followup_task_id', f.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const has = (p: string) => permissions.has(p); const task = ((ts ?? []) as { id: string; due_at: string | null; colour: string | null }[])[0]; const questions = (qs ?? []) as unknown as OutcomeQuestion[]; const scored = sc as Scored | null; const all = (others ?? []) as Other[];
  const due = f.status === 'due'; const can = due && permissions.has('followup.work'); const late = due && daysFrom(f.due_on) < 0; const bad = f.red_flag || f.status === 'missed';
  // The plan after going home as a line: this follow-up is where the reader stands. A long plan shows the part around it.
  const at = all.findIndex((o) => o.id === f.id); const from = Math.max(0, Math.min(at - 3, all.length - 6)); const line: LineStop[] = [...(f.discharged_at ? [{ key: 'home', label: 'Went home', sub: dayMonth(f.discharged_at), state: 'done' as const, gap: null }] : []),
    ...all.slice(from, from + 6).map((o) => ({ key: o.id, label: o.title, sub: dayMonth(dayOf(o)), state: (o.id === f.id && due ? (late ? 'late' : 'here') : o.status === 'due' ? 'next' : o.status === 'done' ? 'done' : 'skip') as LineStop['state'], gap: null }))];

  return (
    <div>
      <RoomBack {...(mayOpen('/followups', has) ? { href: '/followups', label: 'Follow-ups' } : { href: '/', label: 'My work' })} />
      <RoomHead who={{ id: f.person_id, name: f.full_name, h1: f.health1_id, age: by.age, sex: by.sex, language: by.language, mobile: by.phone, practice: f.is_training }} chart={mayOpen('/people/x', has)} here={by.here} line={line} lineLabel="The plan after going home"
        what={<span>{f.title}</span>} under={[by.what && by.what !== f.title ? by.what : null, plain(f.consultant_name)]}
        chips={<Chip tone={toneOf(f)}><span>{followupSaid(f)}</span></Chip>}
        stats={<><Stat label={due ? 'Due' : 'Was due'} value={<span className={late ? 'text-red-700' : ''}><DayWords day={f.due_on} /></span>} sub={late ? <span className="font-semibold text-red-700"><span data-keep-words>{-daysFrom(f.due_on)} d</span> <span>late</span></span> : null} />{f.discharged_at ? <Stat label="Went home" value={<span data-keep-words>{dayMonth(f.discharged_at)}</span>} sub={<><span>day</span> <span data-keep-words>{-daysFrom(f.discharged_at)}</span></>} /> : null}
          <Stat label="Tried" value={<span data-keep-words>{f.attempts}</span>} sub={f.attempts > 0 && due ? <span>no answer so far</span> : null} /></>} />

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px]">
        <div className="min-w-0 space-y-3 max-xl:order-2">
          {can && code && questions.length > 0 ? <Panel><PanelHead title="Questions on how the patient is doing" /><div className="dense max-w-3xl p-3"><OutcomeForm followup={f.id} questions={questions} /></div></Panel> : null}
          {!due ? (
            <Panel><PanelHead title="What came out" /><div className="p-3 text-head">
              <p className={bad ? 'font-semibold text-red-700' : 'font-semibold text-teal-900'}><span>{followupSaid(f)}</span>{f.visit_on ? <span data-keep-words>, {dayWord(f.visit_on)}</span> : null}</p>
              {f.note ? <p className="mt-1 whitespace-pre-line break-words" data-keep-words>{f.note}</p> : null}{f.done_at ? <p className="mt-1 text-grid text-slate-600" data-keep-words>{dayWord(f.done_at)}, {clock(f.done_at)}</p> : null}{f.red_flag ? <p className="mt-2 text-grid">The doctor’s team was told.</p> : null}</div></Panel>) : null}
          {scored ? (
            <Panel><PanelHead title="Answers" note={<><b className="text-name font-semibold text-slate-900" data-keep-words>{scored.score}</b> <span>of 100, 100 is best</span></>} />
              <ul className="divide-y divide-line px-3 text-grid">{questions.map((q) => <li key={q.code} className="flex justify-between gap-4 py-1.5"><span className="min-w-0">{q.label}</span><b className="shrink-0 font-semibold">{typeof scored.answers[q.code] === 'boolean' ? (scored.answers[q.code] ? 'Yes' : 'No') : String(scored.answers[q.code] ?? '-')}</b></li>)}</ul>
              {scored.taken_by_name ? <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>Asked by</span> <span data-keep-words>{plain(scored.taken_by_name)}</span></p> : null}</Panel>) : null}
          <Panel><PanelHead title="All follow-ups of this patient" note={<span data-keep-words>{all.length}</span>} />
            <ul className="divide-y divide-line text-grid">{all.map((o) => { const row = <><span className="w-24 shrink-0 tabular-nums text-slate-600" data-keep-words>{dayMonth(dayOf(o))}</span><span className="min-w-0 flex-1 font-medium">{o.title}</span><Chip tone={toneOf(o)}><span>{followupSaid(o)}</span></Chip></>; return <li key={o.id}>{o.id === f.id ? <span className="flex min-h-11 items-center gap-x-4 bg-teal-50 px-3 py-1.5 lg:min-h-9" aria-current="true">{row}</span> : <Link href={`/followups/${o.id}`} className="flex min-h-11 items-center gap-x-4 px-3 py-1.5 hover:bg-slate-50 lg:min-h-9">{row}</Link>}</li>; })}</ul></Panel>
        </div>
        <div className="min-w-0 space-y-3 max-xl:order-1">
          {can && task ? <StepAside id={`task:${task.id}`} /> : can && f.kind === 'visit' ? <><NothingNow /><StepLink href={`/appointments/new?person=${f.person_id}`}>Book the visit now</StepLink><p className="px-1 text-xs text-slate-600">The call centre calls the patient before this day to book the visit.</p></>
            // With questions of its own, the answers stand on the left: "all fine" beside them would close it without any.
            : can && code && questions.length > 0 ? null : can ? <><Panel><PanelHead title="The patient has already told us" /><div className="dense p-3"><FollowupForm followup={f.id} /></div></Panel><p className="px-1 text-xs text-slate-600">The call comes on My work on its day.</p></> : due ? <NothingNow next={{ label: f.title, desk: 'Follow-up desk', staff: null, due: task?.due_at ?? null }} /> : null}
          {can && code && questions.length > 0 ? <Panel><PanelHead title="Send the questions to the patient’s phone" /><div className="p-3"><OutcomeLinkForm followup={f.id} phone={by.phone} language={by.language} /></div></Panel> : null}
          <WhyAside risk={by.risk} reasons={by.reasons} steps={by.steps} person={f.person_id} phone={by.phone} />
        </div>
      </div>
    </div>
  );
}
