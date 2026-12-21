import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDuration, formatTimeIST } from '@/lib/format';
import { todayIST, addDays } from '@/lib/appointments';
import { nextStep, VISIT_STATUS } from '@/lib/opd';
import { StaffShell } from '@/components/staff/StaffShell';
import { OutcomeForm, StepButton } from '../OpdForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One OPD visit: the token, the time of each step, and what the visit ended with. */
export default async function VisitPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('opd_visit_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const v = data as {
    id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; lead_id: string | null;
    consultant_name: string; speciality_name: string | null; visit_date: string; token_no: number; is_walk_in: boolean; status: string;
    arrived_at: string; vitals_at: string | null; called_at: string | null; consult_ended_at: string | null; billing_done_at: string | null; left_at: string | null;
    outcome_code: string | null; outcome_name: string | null; outcome_note: string | null; followup_on: string | null; is_training: boolean; waited_seconds: number | null;
  };
  const open = v.status !== 'left' && v.status !== 'cancelled';
  const canManage = permissions.has('opd.manage') && open;
  const canOutcome = permissions.has('opd.outcome') && (v.status === 'in_consult' || v.status === 'consult_done');
  const [outcomes, caseRow] = await Promise.all([
    canOutcome ? crm.from('visit_outcome').select('code, name, needs_date').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    permissions.has('case.view') ? crm.from('admission_case').select('id').eq('opd_visit_id', v.id).is('deleted_at', null).limit(1).maybeSingle() : Promise.resolve({ data: null }),
    crm.rpc('log_read', { p_table: 'opd_visit', p_row_id: v.id, p_person_id: v.person_id, p_centre_id: v.centre_id }),
  ]);
  const caseId = (caseRow.data as { id: string } | null)?.id ?? null;
  const next = nextStep(v.status, Boolean(v.outcome_code), Boolean(v.billing_done_at));
  const steps: [string, string | null][] = [
    ['Arrived', v.arrived_at], ['Vitals done', v.vitals_at], ['Called in', v.called_at], ['Consult over', v.consult_ended_at],
    ['Billing done', v.billing_done_at], [v.status === 'cancelled' ? 'Check-in cancelled' : 'Left', v.left_at],
  ];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/opd" className="text-sm font-medium text-brand">‹ OPD today</Link>
      {searchParams.notice === 'token' ? (
        <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-base font-medium text-teal-900">Checked in. Tell the patient: token {v.token_no} for {v.consultant_name}.</p>
      ) : null}
      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex h-14 w-14 items-center justify-center rounded-lg bg-slate-100 text-2xl font-semibold">{v.token_no}</span>
          <div className="min-w-0">
            <h1 className="break-words text-xl font-semibold">{v.full_name} <span className="text-base font-normal text-slate-600">{v.health1_id}</span></h1>
            <p className="text-base">{v.consultant_name}{v.speciality_name ? ` · ${v.speciality_name}` : ''} · {v.centre_name}</p>
          </div>
        </div>
        <p className="mt-2 text-base font-medium">
          {VISIT_STATUS[v.status]}{v.is_walk_in ? ' · walk-in' : ''}{v.is_training ? ' · practice' : ''}
          {v.waited_seconds !== null ? <span className="font-normal text-slate-700"> · {open && !v.called_at ? 'waiting' : 'waited'} {formatDuration(v.waited_seconds)}</span> : null}
        </p>
        {v.outcome_name ? (
          <p className="mt-1 text-base">Ended with: <span className="font-medium">{v.outcome_name}</span>{v.followup_on ? `, come back on ${formatDateIST(`${v.followup_on}T12:00:00+05:30`)}` : ''}{v.outcome_note ? ` · ${v.outcome_note}` : ''}</p>
        ) : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/people/${v.person_id}`} className="font-medium text-brand">Open patient screen</Link>
          {v.lead_id ? <Link href={`/leads/${v.lead_id}`} className="font-medium text-brand">Open lead</Link> : null}
          {caseId ? <Link href={`/cases/${caseId}`} className="font-medium text-brand">Open admission case</Link> : null}
        </p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {canManage && next && next !== 'outcome' ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-base font-semibold">Next step</h2>
              <StepButton visitId={v.id} step={next.step} label={next.label} wide />
              {next.step === 'vitals_done' ? <div className="mt-2"><StepButton visitId={v.id} step="called_in" label="Call in without vitals" tone="quiet" wide /></div> : null}
            </section>
          ) : null}
          {canOutcome ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="mb-3 text-base font-semibold">Outcome</h2>
              <OutcomeForm visitId={v.id} current={v.outcome_code ?? ''} note={v.outcome_note ?? ''} followup={v.followup_on ?? ''} minDate={addDays(todayIST(), 1)}
                outcomes={((outcomes.data ?? []) as { code: string; name: string; needs_date: boolean }[]).map((o) => ({ value: o.code, label: o.name, needsDate: o.needs_date }))} />
            </section>
          ) : open && v.status !== 'waiting' && v.status !== 'vitals_done' && !v.outcome_code ? (
            <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">The outcome is not recorded yet. The doctor or the OPD coordinator records it before the patient leaves.</p>
          ) : null}
        </div>
        <div className="space-y-4">
          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-3 text-base font-semibold">Times</h2>
            <dl className="space-y-1 text-sm">
              {steps.map(([label, at]) => (
                <div key={label} className="flex justify-between gap-3"><dt className="text-slate-600">{label}</dt><dd className="font-medium">{at ? formatTimeIST(at) : '—'}</dd></div>
              ))}
            </dl>
          </section>
          {canManage && (v.status === 'waiting' || v.status === 'vitals_done') ? (
            <section className="rounded-xl border border-slate-200 bg-white p-4">
              <h2 className="mb-1 text-base font-semibold">Checked in by mistake?</h2>
              <p className="mb-3 text-sm text-slate-600">Takes the patient off today&apos;s list. An appointment goes back to booked.</p>
              <StepButton visitId={v.id} step="cancelled" label="Cancel this check-in" tone="quiet" wide />
            </section>
          ) : null}
        </div>
      </div>
    </StaffShell>
  );
}
