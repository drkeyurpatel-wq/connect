import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Quiet, quietLink } from '@/components/line/Group';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { DueText, Go, Stub } from '@/components/line/Slip';
import { clock, daysFrom, dayWord, dueOf } from '@/lib/due';
import { FOLLOWUP_SAID } from '@/lib/followups';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { FollowupForm } from '../FollowupForm';
import { OutcomeForm, type OutcomeQuestion } from '../OutcomeForm';
import { OutcomeLinkForm } from '../OutcomeLinkForm';

type Row = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_id: string | null; consultant_name: string | null; title: string; kind: string; step_code: string; due_on: string;
  status: string; outcome: string | null; attempts: number; red_flag: boolean; note: string | null; visit_on: string | null; done_at: string | null; discharged_at: string | null; is_training: boolean;
};
type Scored = { score: number; answers: Record<string, number | boolean>; taken_by_name: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const box = 'rounded-lg border border-slate-300 p-4'; const summary = 'min-h-8 cursor-pointer text-lg font-semibold';
const said = (r: { status: string; outcome: string | null }) => (r.status === 'due' ? 'Not done yet' : r.status === 'missed' ? 'Not reached after 3 tries' : r.status === 'cancelled' ? 'Not coming' : FOLLOWUP_SAID[r.outcome ?? ''] ?? 'Closed');

/** One follow-up: the next step, what was said, and the patient's other follow-ups. */
export default async function FollowupPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('followup.view') || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: ts }] = await Promise.all([
    crm.from('followup_live').select('id, centre_id, person_id, full_name, health1_id, consultant_id, consultant_name, title, kind, step_code, due_on, status, outcome, attempts, red_flag, note, visit_on, done_at, discharged_at, is_training').eq('id', params.id).maybeSingle(),
    crm.from('task_live').select('id, due_at, colour').eq('subject_type', 'followup').eq('subject_id', params.id).eq('status', 'open').order('due_at').limit(1),
    crm.rpc('log_read', { p_table: 'followup_task', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const f = data as Row | null;
  if (!f) notFound();
  // A day 90, 180 or 365 follow-up carries the code of its questions in its step code.
  const code = f.step_code.startsWith('OUTCOMEQ:') ? f.step_code.split(':')[1] : null;
  const [{ data: others }, { data: qs }, { data: sc }] = await Promise.all([
    crm.from('followup_live').select('id, title, due_on, status, outcome').eq('person_id', f.person_id).neq('id', f.id).order('due_on').limit(20),
    code ? crm.from('outcome_question').select('code, label, kind, questionnaire:questionnaire_id!inner(code)').eq('questionnaire.code', code).eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    code ? crm.from('outcome_score_live').select('score, answers, taken_by_name').eq('followup_task_id', f.id).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const task = ((ts ?? []) as { id: string; due_at: string | null; colour: string | null }[])[0]; const questions = (qs ?? []) as unknown as OutcomeQuestion[]; const scored = sc as Scored | null;
  const rest = (others ?? []) as { id: string; title: string; due_on: string; status: string; outcome: string | null }[];
  const due = f.status === 'due'; const can = due && permissions.has('followup.work'); const late = due && daysFrom(f.due_on) < 0;

  return (
    <div>
      <Back href="/followups">Follow-ups</Back>
      <HeadSlip stub={<Stub ticket={null} icon={f.kind === 'visit' ? 'appointments' : 'calls'} tone={late ? 'late' : undefined} />} person={f.person_id} name={f.full_name} h1={f.health1_id} practice={f.is_training}
        side={can && task && !code ? <Go href={`/do/${task.id}`}>Call the patient</Go> : null}>
        <p className="text-lg font-semibold" data-keep-words>{f.title}</p>
        <p className="text-base text-slate-600">{f.consultant_name ? <span data-keep-words>{f.consultant_name}</span> : null}{f.discharged_at ? <>{f.consultant_name ? ', ' : ''}<span>went home</span> {dayWord(f.discharged_at)}</> : null}</p>
        {due ? <p className="text-base">{task ? <DueText due={dueOf(task.due_at, task.colour)} /> : <span className={late ? 'font-semibold text-red-700' : 'font-medium'}><span>{late ? 'Was due' : 'Due'}</span> {dayWord(f.due_on)}</span>}{f.attempts > 0 ? <span className="font-medium text-amber-800">, <span>no answer so far, tried</span> {f.attempts}</span> : null}</p> : null}
      </HeadSlip>

      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <section className="min-w-0 space-y-5">
          {can && code && questions.length > 0 ? (
            <>
              <OutcomeForm followup={f.id} questions={questions} />
              <details className={box}><summary className={summary}>Send the questions to the patient’s phone</summary><div className="mt-4"><OutcomeLinkForm followup={f.id} /></div></details>
              {task ? <p><Go href={`/do/${task.id}`} kind="plain">The patient did not answer</Go></p> : null}
            </>
          ) : can && !task ? (
            <>
              <p className="text-base">{f.kind === 'visit' ? 'The call centre calls the patient before this day to book the visit.' : 'The call comes on My work on its day.'}</p>
              {f.kind === 'visit' ? <Go href={`/appointments/new?person=${f.person_id}`}>Book the visit now</Go> : <details className={box}><summary className={summary}>The patient has already told us</summary><div className="mt-4"><FollowupForm followup={f.id} /></div></details>}
            </>
          ) : due && !can ? <p className="text-base text-slate-600">The follow-up desk calls this patient.</p> : null}
          {!due ? (
            <div className={box}>
              <p className={`text-lg font-semibold ${f.red_flag || f.status === 'missed' ? 'text-red-700' : 'text-teal-800'}`}><span>{said(f)}</span>{f.visit_on ? <span data-keep-words>, {dayWord(f.visit_on)}</span> : null}</p>
              {f.note ? <p className="mt-1 whitespace-pre-line break-words text-base" data-keep-words>{f.note}</p> : null}
              {f.done_at ? <p className="mt-1 text-base text-slate-600" data-keep-words>{dayWord(f.done_at)}, {clock(f.done_at)}</p> : null}
              {f.red_flag ? <p className="mt-2 text-base">The doctor’s team was told.</p> : null}
            </div>) : null}
          {scored ? (
            <div className={box}><p className="text-3xl font-bold">{scored.score}<span className="text-base font-normal text-slate-600"> <span>of 100, 100 is best</span></span></p>
              <ul className="mt-3 divide-y divide-slate-200 text-base">{questions.map((q) => <li key={q.code} className="flex justify-between gap-4 py-2"><span className="min-w-0">{q.label}</span><b className="shrink-0">{typeof scored.answers[q.code] === 'boolean' ? (scored.answers[q.code] ? 'Yes' : 'No') : String(scored.answers[q.code] ?? '-')}</b></li>)}</ul>
              {scored.taken_by_name ? <p className="mt-2 text-base text-slate-600"><span>Asked by</span> <span data-keep-words>{scored.taken_by_name}</span></p> : null}</div>) : null}
        </section>
        <section className="min-w-0">
          <h2 className="text-lg font-semibold">All follow-ups of this patient</h2>
          {rest.length === 0 ? <p className="mt-1 text-base text-slate-600">There are no others.</p> : <ul className="mt-1 divide-y divide-slate-200 border-b border-slate-200">{rest.map((o) => <li key={o.id}><Link href={`/followups/${o.id}`} className="flex min-h-12 flex-wrap items-center justify-between gap-x-4 py-2.5 text-base hover:bg-slate-50"><span className="min-w-0 font-medium" data-keep-words>{o.title}</span><span className="text-slate-600"><span>{said(o)}</span>, {dayWord(o.due_on)}</span></Link></li>)}</ul>}
          <Quiet>{permissions.has('person.view') ? <Link href={`/people/${f.person_id}`} className={quietLink}>Open the patient</Link> : null}</Quiet>
        </section>
      </div>
    </div>
  );
}
