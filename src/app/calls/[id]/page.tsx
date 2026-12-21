import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST, formatDuration } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { OverrideForm, RecordingUpload, ScoreForm, type Line } from './CallForms';

type Call = {
  id: string; centre_id: string; centre_name: string; person_id: string | null; full_name: string | null; health1_id: string | null; lead_id: string | null;
  staff_id: string | null; staff_name: string | null; agent_ref: string | null; direction: 'in' | 'out'; status: string; started_at: string; duration_seconds: number | null;
  wait_seconds: number | null; queue: string | null; party_masked: string | null; note: string | null; has_recording: boolean; provider: string; waiting_for_call_back: boolean;
};
type Mark = { level: 'yes' | 'partly' | 'no'; points: number; weight: number; line: string | null };
type Score = {
  id: string; scorecard_id: string; scorecard_version: number; source: string; criteria_scores: Record<string, Mark>; critical_fails: string[]; points: number; total: number;
  critical_fail: boolean; note: string | null; scored_by_name: string | null; is_current: boolean; override_total: number | null; override_note: string | null;
  overridden_by_name: string | null; overridden_at: string | null; final_total: number; created_at: string;
};
type Item = { scorecard_id: string; kind: 'criterion' | 'critical'; code: string; label: string; weight: number; display_order: number };
const OUTCOME: Record<string, string> = { answered: 'Spoke', missed: 'Missed', not_answered: 'No answer', failed: 'Did not connect' };
const LEVEL: Record<string, string> = { yes: 'Yes', partly: 'Partly', no: 'No' };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const card = 'mt-4 rounded-xl border border-slate-200 bg-white p-4';

/** One call: who, when, the recording, and its quality score. */
export default async function CallPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('call_live')
    .select('id, centre_id, centre_name, person_id, full_name, health1_id, lead_id, staff_id, staff_name, agent_ref, direction, status, started_at, duration_seconds, wait_seconds, queue, party_masked, note, has_recording, provider, waiting_for_call_back')
    .eq('id', params.id).maybeSingle();
  const call = data as Call | null;
  if (!call) notFound();
  await crm.rpc('log_read', { p_table: 'call', p_row_id: call.id, p_person_id: call.person_id, p_centre_id: call.centre_id });

  const [{ data: scoreRows }, { data: cards }] = await Promise.all([
    crm.from('call_score_live').select('id, scorecard_id, scorecard_version, source, criteria_scores, critical_fails, points, total, critical_fail, note, scored_by_name, is_current, override_total, override_note, overridden_by_name, overridden_at, final_total, created_at')
      .eq('call_id', call.id).order('created_at', { ascending: false }),
    crm.from('call_scorecard').select('id, version, status').is('deleted_at', null),
  ]);
  const scores = (scoreRows ?? []) as Score[];
  const score = scores.find((s) => s.is_current) ?? null;
  const active = ((cards ?? []) as { id: string; version: number; status: string }[]).find((c) => c.status === 'active') ?? null;
  const wanted = [active?.id, score?.scorecard_id].filter((v): v is string => Boolean(v));
  const { data: itemRows } = wanted.length > 0
    ? await crm.from('call_scorecard_item').select('scorecard_id, kind, code, label, weight, display_order').in('scorecard_id', wanted).is('deleted_at', null).order('display_order')
    : { data: [] };
  const items = (itemRows ?? []) as Item[];
  const lines = (id: string | undefined, kind: Item['kind']): Line[] => items.filter((i) => i.scorecard_id === id && i.kind === kind).map((i) => ({ code: i.code, label: i.label, weight: i.weight }));
  const scored = score ? items.filter((i) => i.scorecard_id === score.scorecard_id) : [];

  const mayScore = permissions.has('call.score') && call.status === 'answered' && call.staff_id !== profile.staff_id && active !== null;
  const mayUpload = permissions.has('call.import') && !call.has_recording;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/calls" className="text-sm font-medium text-brand">← Calls</Link>
      <h1 className="mt-2 break-words text-xl font-semibold">{call.full_name ?? 'Number not on record'} <span className="text-base font-normal text-slate-600">{call.health1_id ?? call.party_masked ?? ''}</span></h1>
      <p className="mt-1 text-sm text-slate-700">
        {call.direction === 'in' ? 'Incoming' : 'Outgoing'} · {OUTCOME[call.status] ?? call.status}
        {call.status === 'answered' && call.duration_seconds ? ` · ${formatDuration(call.duration_seconds)}` : ''}
        {call.wait_seconds ? ` · waited ${formatDuration(call.wait_seconds)}` : ''}
      </p>
      <p className="mt-0.5 text-sm text-slate-600">
        {formatDateTimeIST(call.started_at)} · {call.centre_name} · {call.staff_name ?? (call.agent_ref ? `${call.agent_ref} (agent not matched)` : 'no agent')}{call.provider === 'manual' ? ' · logged by hand' : ''}
      </p>
      {call.note ? <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{call.note}</p> : null}
      <div className="mt-3 flex flex-wrap gap-2">
        {call.lead_id ? <Link href={`/leads/${call.lead_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Open the lead</Link> : null}
        {call.person_id ? <Link href={`/people/${call.person_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Open the patient</Link> : null}
      </div>

      <section className={card}>
        <h2 className="text-base font-semibold">Recording</h2>
        {call.has_recording ? (
          <>
            <audio controls preload="none" src={`/calls/${call.id}/recording`} className="mt-3 w-full" />
            <p className="mt-2 text-xs text-slate-500">Each time this is played, your name and the time are written to the log.</p>
          </>
        ) : mayUpload ? (
          <div className="mt-3"><RecordingUpload callId={call.id} centreId={call.centre_id} /></div>
        ) : (
          <p className="mt-2 text-sm text-slate-600">No recording has been added for this call.</p>
        )}
      </section>

      <section className={card}>
        <h2 className="text-base font-semibold">Quality score</h2>
        {score ? (
          <>
            <p className="mt-2 text-3xl font-semibold">{score.final_total}<span className="text-base font-normal text-slate-600"> of 100</span></p>
            {score.critical_fail ? <p className="mt-1 inline-block rounded-lg bg-red-50 px-2 py-1 text-sm font-semibold text-red-800">Critical fail</p> : null}
            <p className="mt-1 text-sm text-slate-600">
              Scored by {score.scored_by_name ?? 'the system'} on {formatDateTimeIST(score.created_at)} · Scorecard {score.scorecard_version}
            </p>
            {score.override_total !== null ? (
              <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                First score {score.total}. Changed to {score.override_total} by {score.overridden_by_name ?? 'a supervisor'}{score.overridden_at ? ` on ${formatDateTimeIST(score.overridden_at)}` : ''}: {score.override_note}
              </p>
            ) : null}
            <ul className="mt-3 divide-y divide-slate-100">
              {scored.filter((i) => i.kind === 'criterion').map((i) => {
                const m = score.criteria_scores[i.code];
                if (!m) return null;
                return (
                  <li key={i.code} className="py-2 text-sm">
                    <div className="flex items-start justify-between gap-3">
                      <span className="min-w-0">{i.label}</span>
                      <span className={`shrink-0 font-semibold ${m.level === 'yes' ? 'text-emerald-700' : m.level === 'partly' ? 'text-amber-700' : 'text-red-700'}`}>{LEVEL[m.level]} · {m.points}/{m.weight}</span>
                    </div>
                    {m.line ? <p className="mt-0.5 text-slate-600">“{m.line}”</p> : null}
                  </li>
                );
              })}
            </ul>
            {score.critical_fails.length > 0 ? (
              <p className="mt-2 text-sm text-red-800">Marked: {score.critical_fails.map((c) => scored.find((i) => i.code === c)?.label ?? c).join('; ')}</p>
            ) : null}
            {score.note ? <p className="mt-2 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-800">{score.note}</p> : null}
            {scores.length > 1 ? <p className="mt-2 text-xs text-slate-500">This call was scored {scores.length} times. Earlier scores are kept: {scores.filter((s) => !s.is_current).map((s) => s.final_total).join(', ')}.</p> : null}
          </>
        ) : (
          <p className="mt-2 text-sm text-slate-600">
            {call.status !== 'answered' ? 'Only a call that was answered is scored.' : 'Not scored yet.'}
          </p>
        )}
        {mayScore && score ? (
          <details className="mt-4 rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-semibold">Change the score</summary>
            <div className="mt-3"><OverrideForm callId={call.id} scoreId={score.id} /></div>
          </details>
        ) : null}
        {mayScore ? (
          score ? (
            <details className="mt-3 rounded-lg border border-slate-200 p-3">
              <summary className="cursor-pointer text-sm font-semibold">Score the call again</summary>
              <div className="mt-3"><ScoreForm callId={call.id} criteria={lines(active?.id, 'criterion')} critical={lines(active?.id, 'critical')} again /></div>
            </details>
          ) : (
            <div className="mt-3"><ScoreForm callId={call.id} criteria={lines(active?.id, 'criterion')} critical={lines(active?.id, 'critical')} again={false} /></div>
          )
        ) : null}
        {permissions.has('call.score') && call.status === 'answered' && call.staff_id === profile.staff_id ? (
          <p className="mt-3 text-sm text-slate-600">This is your own call. Someone else must score it.</p>
        ) : null}
      </section>
    </StaffShell>
  );
}
