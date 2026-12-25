import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { FollowupForm } from '../FollowupForm';
import { OutcomeForm, type OutcomeQuestion } from '../OutcomeForm';
import { OutcomeLinkForm } from '../OutcomeLinkForm';

type Row = {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; title: string; kind: string; step_code: string; due_on: string;
  status: string; outcome: string | null; attempts: number; red_flag: boolean; note: string | null; visit_on: string | null; done_at: string | null; discharged_at: string | null; is_training: boolean;
};
const OUTCOME: Record<string, string> = { fine: 'Patient is fine', concern: 'Patient has a concern', no_answer: 'No answer', booked: 'Visit booked', declined: 'Will not come' };

/** One follow-up: who to call, about what, and one tap for what happened. */
export default async function FollowupPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('followup.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('followup_live')
    .select('id, centre_id, person_id, full_name, health1_id, consultant_name, title, kind, step_code, due_on, status, outcome, attempts, red_flag, note, visit_on, done_at, discharged_at, is_training')
    .eq('id', params.id).maybeSingle();
  const f = data as Row | null;
  if (!f) notFound();
  await crm.rpc('log_read', { p_table: 'followup_task', p_row_id: f.id, p_person_id: f.person_id, p_centre_id: f.centre_id });
  const { data: others } = await crm.from('followup_live').select('id, title, due_on, status, outcome').eq('person_id', f.person_id).neq('id', f.id).order('due_on').limit(20);
  // A day 90, 180 or 365 outcome follow-up carries its questionnaire's code in its step code.
  const outcomeCode = f.step_code.startsWith('OUTCOMEQ:') ? f.step_code.split(':')[1] : null;
  let questions: OutcomeQuestion[] = [];
  type Scored = { score: number; answers: Record<string, number | boolean>; taken_by_name: string | null };
  let scored = null as Scored | null;
  if (outcomeCode) {
    const { data: qn } = await crm.from('outcome_questionnaire').select('id').eq('code', outcomeCode).maybeSingle();
    if (qn) {
      const { data: qs } = await crm.from('outcome_question').select('code, label, kind').eq('questionnaire_id', (qn as { id: string }).id).eq('active', true).is('deleted_at', null).order('display_order');
      questions = (qs ?? []) as OutcomeQuestion[];
    }
    const { data: sc } = await crm.from('outcome_score_live').select('score, answers, taken_by_name').eq('followup_task_id', f.id).maybeSingle();
    scored = (sc as Scored | null) ?? null;
  }
  const rest = (others ?? []) as { id: string; title: string; due_on: string; status: string; outcome: string | null }[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/followups" className="text-sm font-medium text-brand">‹ Follow-ups</Link>
      <section className="mt-2 card p-4">
        <h1 className="break-words page-title">{f.full_name}{f.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 align-middle text-xs font-medium">Practice</span> : null}</h1>
        <p className="text-sm text-slate-700">{f.health1_id}{f.consultant_name ? ` · ${f.consultant_name}` : ''}{f.discharged_at ? ` · went home ${formatDateIST(f.discharged_at)}` : ''}</p>
        <p className="mt-2 break-words text-base font-medium">{f.title}</p>
        <p className="text-sm text-slate-700">Due {formatDateIST(f.due_on)}{f.attempts > 0 && f.status === 'due' ? ` · tried ${f.attempts} ${f.attempts === 1 ? 'time' : 'times'}, no answer` : ''}</p>
        <Link href={`/people/${f.person_id}`} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Patient screen, for the phone number</Link>
      </section>

      <section className="mt-4 card p-4">
        {f.status === 'due' ? (
          permissions.has('followup.work') ? (
            <>
              {outcomeCode && questions.length > 0 ? (
                <>
                  <h2 className="mb-3 text-base font-semibold">Ask these on the call</h2>
                  <OutcomeForm followupId={f.id} questions={questions} />
                  <details className="mt-4 rounded-lg border border-slate-200 p-3">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Send the questions to the patient&apos;s phone instead</summary>
                    <div className="mt-3"><OutcomeLinkForm followupId={f.id} /></div>
                  </details>
                  <details className="mt-4 rounded-lg border border-slate-200 p-3">
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold">Could not ask the questions</summary>
                    <div className="mt-3"><FollowupForm followupId={f.id} kind="call" minDate={todayIST()} /></div>
                  </details>
                </>
              ) : null}
              {!outcomeCode && f.kind === 'survey' && permissions.has('survey.take') ? (
                <Link href={`/surveys/new?followup=${f.id}`} className="mb-4 flex min-h-12 items-center justify-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Patient answered: take the feedback score</Link>
              ) : null}
              {outcomeCode && questions.length > 0 ? null : <FollowupForm followupId={f.id} kind={f.kind} minDate={todayIST()} />}
            </>
          ) : <p className="text-sm text-slate-600">Waiting for the follow-up desk.</p>
        ) : (
          <>
            <p className={`text-base font-semibold ${f.red_flag ? 'text-red-800' : ''}`}>{f.status === 'missed' ? 'Missed: no answer after 3 tries' : OUTCOME[f.outcome ?? ''] ?? 'Closed'}{f.visit_on ? ` · visit on ${formatDateIST(f.visit_on)}` : ''}</p>
            {scored ? (
              <div className="mt-2 rounded-lg bg-slate-50 p-3">
                <p className="text-2xl font-semibold">{scored.score}<span className="text-sm font-normal text-slate-600"> of 100 (100 is best)</span></p>
                <ul className="mt-2 space-y-1 text-sm">
                  {questions.map((q) => (
                    <li key={q.code} className="flex items-start justify-between gap-3"><span className="min-w-0">{q.label}</span>
                      <span className="shrink-0 font-semibold">{typeof scored?.answers[q.code] === 'boolean' ? (scored?.answers[q.code] ? 'Yes' : 'No') : String(scored?.answers[q.code] ?? '—')}</span></li>
                  ))}
                </ul>
                {scored.taken_by_name ? <p className="mt-2 text-xs text-slate-500">Asked by {scored.taken_by_name}</p> : null}
              </div>
            ) : null}
            {f.note ? <p className="mt-1 break-words text-sm text-slate-800">“{f.note}”</p> : null}
            {f.done_at ? <p className="mt-1 text-sm text-slate-600">{formatDateTimeIST(f.done_at)}</p> : null}
            {f.red_flag ? <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-900">The patient coordinator has a task to tell the doctor’s team.</p> : null}
          </>
        )}
      </section>

      {rest.length > 0 ? (
        <section className="mt-5">
          <h2 className="text-base font-semibold">This patient’s other follow-ups</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {rest.map((o) => (
              <li key={o.id}>
                <Link href={`/followups/${o.id}`} className="block rounded-lg border border-slate-200 bg-white px-3 py-2">
                  <span className="break-words font-medium">{o.title}</span>
                  <span className="block text-slate-600">{formatDateIST(o.due_on)} · {o.status === 'due' ? 'not done yet' : o.status === 'missed' ? 'missed' : OUTCOME[o.outcome ?? ''] ?? 'closed'}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
