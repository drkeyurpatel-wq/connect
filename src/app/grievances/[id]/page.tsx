import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { G_CATEGORY, G_CHANNEL, G_RELATION, G_SEVERITY, G_STATUS, severityTone, type GrievanceRow } from '@/lib/grievance';
import { StaffShell } from '@/components/staff/StaffShell';
import { StepForm } from '../GrievanceForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SAT: Record<string, string> = { yes: 'Satisfied', no: 'Not satisfied', not_known: 'Not known' };

function Line({ label, children }: { label: string; children: React.ReactNode }) {
  return <div className="py-1.5"><dt className="text-sm text-slate-600">{label}</dt><dd className="break-words text-base">{children}</dd></div>;
}

/** One grievance: what was said, the clocks, the investigation, the outcome and the review, with the next step. */
export default async function GrievancePage({ params, searchParams }: { params: { id: string }; searchParams: { new?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('grievance.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('grievance_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const g = data as GrievanceRow;
  const canManage = permissions.has('grievance.manage');
  const canClose = permissions.has('grievance.close');
  const [{ data: peopleRows }] = await Promise.all([
    canManage && ['open', 'acknowledged', 'investigating'].includes(g.status) ? crm.rpc('grievance_people', { p_centre: g.centre_id }) : Promise.resolve({ data: [] }),
    crm.rpc('log_read', { p_table: 'grievance', p_row_id: g.id, p_person_id: g.person_id, p_centre_id: g.centre_id }),
  ]);
  const people = (peopleRows ?? []) as { staff_id: string; full_name: string; role_names: string }[];
  const active = ['acknowledged', 'investigating'].includes(g.status);
  const rca = { root_cause: g.root_cause, corrective_action: g.corrective_action, preventive_action: g.preventive_action, owner: g.owner_staff_id };

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/grievances" className="text-sm font-medium text-brand">‹ Grievance register</Link>
      {searchParams.new ? <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Saved as {g.ref_no}. Acknowledge it to the complainant within 24 hours.</p> : null}
      <div className="mt-2 flex flex-wrap items-baseline gap-x-3">
        <h1 className="page-title">{g.ref_no}</h1>
        <span className={`rounded px-2 py-0.5 text-sm font-semibold ${severityTone(g.severity)}`}>{G_SEVERITY[g.severity]}</span>
        <span className="text-base font-medium">{G_STATUS[g.status]}</span>
        {g.overdue ? <span className="rounded bg-red-100 px-2 py-0.5 text-sm font-semibold text-red-800">Late</span> : null}
      </div>
      <div className="mt-3 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className="card p-4">
            <p className="whitespace-pre-wrap break-words text-base">{g.detail}</p>
            <dl className="mt-3 grid gap-x-6 sm:grid-cols-2">
              <Line label="From">
                {g.person_id ? <Link href={`/people/${g.person_id}`} className="font-medium text-brand">{g.full_name}</Link> : g.complainant_name}
                {g.health1_id ? ` · ${g.health1_id}` : ''}{g.complainant_relation ? ` · ${G_RELATION[g.complainant_relation]}` : ''}
              </Line>
              {g.complainant_phone ? <Line label="Phone"><a href={`tel:${g.complainant_phone}`} className="font-medium text-brand">{g.complainant_phone}</a></Line> : null}
              <Line label="About">{G_CATEGORY[g.category]}</Line>
              <Line label="How it came">{G_CHANNEL[g.channel]}{g.admission_id ? <> · <Link href={`/inpatients/${g.admission_id}`} className="font-medium text-brand">open the stay</Link></> : null}</Line>
              <Line label="Received">{formatDateTimeIST(g.received_at)} · {g.centre_name}</Line>
              <Line label="Acknowledged">{g.acknowledged_at ? `${formatDateTimeIST(g.acknowledged_at)} (${g.hours_to_acknowledge} hours${g.acknowledged_in_time ? '' : ', late'})` : 'Not yet'}</Line>
              <Line label="With">{g.owner_name ?? 'Nobody yet'}</Line>
              <Line label="Resolve by">{g.target_at ? formatDateTimeIST(g.target_at) : 'Set when acknowledged'}</Line>
            </dl>
          </section>

          {g.root_cause || g.corrective_action || g.preventive_action || g.resolution_note ? (
            <section className="card p-4">
              <h2 className="mb-1 text-base font-semibold">Investigation and outcome</h2>
              <dl>
                {g.root_cause ? <Line label="Root cause">{g.root_cause}</Line> : null}
                {g.corrective_action ? <Line label="Corrective action">{g.corrective_action}</Line> : null}
                {g.preventive_action ? <Line label="Preventive action">{g.preventive_action}</Line> : null}
                {g.resolution_note ? <Line label="How it was resolved">{g.resolution_note}{g.resolved_at ? ` · ${formatDateTimeIST(g.resolved_at)} (${g.days_open} days${g.resolved_in_time ? '' : ', late'})` : ''}</Line> : null}
                {g.complainant_informed !== null ? <Line label="Complainant told">{g.complainant_informed ? 'Yes' : 'No'} · {SAT[g.complainant_satisfied ?? 'not_known']}</Line> : null}
                {g.reviewed_at ? <Line label="Reviewed">{formatDateTimeIST(g.reviewed_at)}{g.reviewed_by_name ? ` by ${g.reviewed_by_name}` : ''}{g.review_note ? ` · ${g.review_note}` : ''}</Line> : null}
              </dl>
            </section>
          ) : null}
        </div>

        <div className="space-y-4">
          {canManage && g.status === 'open' ? (
            <section className="card p-4">
              <h2 className="mb-2 text-base font-semibold">Acknowledge</h2>
              <p className="mb-3 text-sm text-slate-700">Call or meet the complainant, say sorry for the trouble and tell them who will look into it and by when.</p>
              <StepForm id={g.id} step="acknowledge" label="Acknowledged to the complainant" people={people} severity={g.severity} />
            </section>
          ) : null}
          {canManage && active && !g.complaint_id ? (
            <>
              <section className="card p-4">
                <h2 className="mb-2 text-base font-semibold">Resolve</h2>
                <StepForm id={g.id} step="resolve" label="Mark resolved" severity={g.severity} values={rca} />
              </section>
              <details className="card p-4"><summary className="cursor-pointer text-base font-semibold">Save the investigation so far</summary>
                <div className="mt-3"><StepForm id={g.id} step="investigate" label="Save" tone="quiet" severity={g.severity} values={rca} /></div>
              </details>
              <details className="card p-4"><summary className="cursor-pointer text-base font-semibold">Give it to someone else</summary>
                <div className="mt-3"><StepForm id={g.id} step="assign" label="Give it to them" tone="quiet" people={people} values={rca} /></div>
              </details>
            </>
          ) : null}
          {canClose && g.status === 'resolved' ? (
            <section className="card p-4">
              <h2 className="mb-2 text-base font-semibold">Review and close</h2>
              <p className="mb-3 text-sm text-slate-700">Check the root cause and actions are right, and that the complainant was told.</p>
              <StepForm id={g.id} step="close" label="Close the grievance" />
            </section>
          ) : null}
          {canClose && (g.status === 'resolved' || g.status === 'closed') ? (
            <details className="card p-4"><summary className="cursor-pointer text-base font-semibold">Open it again</summary>
              <div className="mt-3"><StepForm id={g.id} step="reopen" label="Open again" tone="danger" /></div>
            </details>
          ) : null}
          {g.status === 'resolved' && !canClose ? <p className="card p-4 text-sm text-slate-700">Resolved. The unit head or Medical Director reviews and closes it.</p> : null}
          {g.status === 'closed' ? <p className="card p-4 text-sm text-slate-700">Closed. It stays in the register.</p> : null}
          {g.complaint_id && active ? <p className="card p-4 text-sm text-slate-700">Raised on the ward. Closing the complaint on the patient&apos;s stay resolves it here too.</p> : null}
        </div>
      </div>
    </StaffShell>
  );
}
