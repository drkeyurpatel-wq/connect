import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDuration, formatTimeIST } from '@/lib/format';
import { DISCHARGE_TYPE, PAYER_GROUP } from '@/lib/discharge';
import { StaffShell } from '@/components/staff/StaffShell';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { LeftButton, StepDoneButton, StepSkipForm } from '../DischargeForms';

type Case = {
  id: string; centre_id: string; admission_id: string; person_id: string; full_name: string; health1_id: string; discharge_type: string; payer_group: string; status: string;
  fit_at: string | null; left_at: string | null; target_minutes: number | null; consultant_name: string; bed_code: string | null; ward_name: string | null;
  elapsed_seconds: number | null; steps_total: number; steps_closed: number; is_training: boolean;
};
type Step = { id: string; code: string; name: string; target_minutes: number; after_code: string | null; status: string; started_at: string | null; done_at: string | null; note: string | null; owner: { name: string } | null };

/** One discharge: each desk's step with its own clock, and "Patient has left" when all are done. */
export default async function DischargeCasePage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('discharge_live')
    .select('id, centre_id, admission_id, person_id, full_name, health1_id, discharge_type, payer_group, status, fit_at, left_at, target_minutes, consultant_name, bed_code, ward_name, elapsed_seconds, steps_total, steps_closed, is_training')
    .eq('id', params.id).maybeSingle();
  const c = data as Case | null;
  if (!c) notFound();
  await crm.rpc('log_read', { p_table: 'discharge_case', p_row_id: c.id, p_person_id: c.person_id, p_centre_id: c.centre_id });
  const { data: stepRows } = await crm.from('discharge_step').select('id, code, name, target_minutes, after_code, status, started_at, done_at, note, owner:owner_role_id(name)')
    .eq('discharge_case_id', c.id).is('deleted_at', null).order('display_order');
  const steps = (stepRows ?? []) as unknown as Step[];
  const canWork = permissions.has('discharge.work') && c.status === 'in_progress';
  const over = c.target_minutes !== null && (c.elapsed_seconds ?? 0) > c.target_minutes * 60;
  const allClosed = steps.length > 0 && steps.every((s) => s.status !== 'pending');
  const nameOf = (code: string | null) => steps.find((s) => s.code === code)?.name ?? '';
  const now = Date.now();

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <Link href="/discharge" className="text-sm font-medium text-brand">‹ Discharge</Link>
      <section className={`mt-2 rounded-xl border p-4 ${over && c.status !== 'left' ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
        <h1 className="break-words page-title">{c.full_name}{c.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 align-middle text-xs font-medium">Practice</span> : null}</h1>
        <p className="text-sm text-slate-700">{c.health1_id} · bed {c.bed_code ?? '—'}{c.ward_name ? ` · ${c.ward_name}` : ''} · {c.consultant_name}</p>
        <p className={`mt-2 text-2xl font-semibold ${over ? 'text-red-800' : ''}`}>{formatDuration(c.elapsed_seconds ?? 0)} <span className="text-sm font-normal text-slate-700">of {formatDuration((c.target_minutes ?? 0) * 60)} allowed</span></p>
        <p className="text-sm text-slate-700">{PAYER_GROUP[c.payer_group]} · {DISCHARGE_TYPE[c.discharge_type]} · fit at {formatTimeIST(c.fit_at)}{c.left_at ? ` · left at ${formatTimeIST(c.left_at)}` : ''}</p>
        <p className="text-sm text-slate-700">{c.steps_closed} of {c.steps_total} steps done</p>
        <Link href={`/people/${c.person_id}`} className="mt-2 inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Patient screen</Link>
      </section>

      {canWork && allClosed ? <div className="mt-4"><LeftButton caseId={c.id} /></div> : null}
      {c.status === 'left' ? <p className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">The patient has left. The bed has gone for cleaning.</p> : null}

      <ul className="mt-4 space-y-2">
        {steps.map((s) => {
          const waiting = s.status === 'pending' && !s.started_at;
          const dueMs = s.started_at ? new Date(s.started_at).getTime() + s.target_minutes * 60_000 : null;
          const left = s.status === 'pending' && dueMs !== null ? Math.round((dueMs - now) / 1000) : null;
          const took = s.done_at && s.started_at ? Math.round((new Date(s.done_at).getTime() - new Date(s.started_at).getTime()) / 1000) : null;
          return (
            <li key={s.id} className={`rounded-xl border p-4 ${s.status !== 'pending' ? 'border-slate-200 bg-slate-50' : left !== null && left < 0 ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
              <p className="break-words text-base font-medium">{s.status === 'done' ? '✓ ' : ''}{s.name}</p>
              <p className={`text-sm ${left !== null && left < 0 ? 'font-semibold text-red-800' : 'text-slate-700'}`}>{s.owner?.name} ·{' '}
                {s.status === 'done' ? `done at ${formatTimeIST(s.done_at)}${took !== null ? `, took ${formatDuration(took)}` : ''}`
                  : s.status === 'skipped' ? `not needed: ${s.note ?? ''}`
                  : waiting ? `starts after “${nameOf(s.after_code)}”`
                  : left !== null && left >= 0 ? `${formatDuration(left)} left of ${s.target_minutes} min` : `${formatDuration(-(left ?? 0))} late`}</p>
              {canWork && s.status === 'pending' ? (
                <div className="mt-3 space-y-2">
                  {s.code === 'FEEDBACK' && permissions.has('survey.take') ? (
                    <Link href={`/surveys/new?admission=${c.admission_id}`} className="flex min-h-12 items-center justify-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Take feedback now</Link>
                  ) : <StepDoneButton stepId={s.id} />}
                  <details>
                    <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Not needed for this patient</summary>
                    <div className="mt-2"><StepSkipForm stepId={s.id} /></div>
                  </details>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </StaffShell>
  );
}
