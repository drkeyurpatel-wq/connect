import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST, formatDuration, formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, OPEN, STATUS, statusTone, type InsuranceRow } from '@/lib/insurance';
import { StaffShell } from '@/components/staff/StaffShell';
import { StepForms } from '../Forms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One insurance request: where it stands, what happened when, and the next step. */
export default async function CashlessRequestPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('insurance_request_live').select(INSURANCE_COLUMNS).eq('id', params.id).maybeSingle();
  const r = data as InsuranceRow | null;
  if (!r) notFound();
  await crm.rpc('log_read', { p_table: 'insurance_request', p_row_id: r.id, p_person_id: r.person_id, p_centre_id: r.centre_id });
  const canManage = permissions.has('cashless.manage') && OPEN.includes(r.status);
  const steps: [string, string | null, string?][] = [
    ['Started', r.created_at], ['Sent to the insurer', r.sent_at, r.claim_ref ? `reference ${r.claim_ref}` : undefined],
    ['Insurer asked a question', r.query_at, r.query_text ?? undefined], ['Question answered', r.answered_at],
    [r.status === 'withdrawn' ? 'Withdrawn' : 'Decided', r.decided_at, r.decided_at && r.status !== 'withdrawn' ? STATUS[r.status] : undefined],
  ];
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/cashless" className="text-sm font-medium text-brand">‹ Insurance approvals</Link>
      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="page-title break-words">{r.full_name}</h1>
          <span className="text-base text-slate-600">{r.health1_id}</span>
          <span className={`rounded-full px-2.5 py-0.5 text-sm font-semibold ${statusTone(r.status)}`}>{STATUS[r.status] ?? r.status}</span>
        </div>
        <p className="mt-1 text-base">{KIND[r.kind] ?? r.kind} · {r.payer_name}{r.tpa_name ? ` through ${r.tpa_name}` : ''}</p>
        <p className="text-sm text-slate-700">{[r.consultant_name, r.centre_name].filter(Boolean).join(' · ')}</p>
        <p className="mt-2 text-base">
          Asked: <span className="font-semibold">{formatRupees(r.requested_paise)}</span>
          {r.decided_at && r.status !== 'withdrawn' ? <> · approved: <span className="font-semibold">{formatRupees(r.approved_paise)}</span></> : null}
          {!r.decided_at ? <span className="text-slate-600"> · {r.status === 'to_send' ? 'not sent yet' : r.status === 'query' ? 'question open' : 'with the insurer'} for {formatDuration(r.waiting_seconds)}</span> : null}
        </p>
        {r.note ? <p className="mt-1 text-sm text-slate-700">Note: {r.note}</p> : null}
        <p className="mt-2 flex flex-wrap gap-x-4 text-sm">
          <Link href={`/people/${r.person_id}`} className="font-medium text-brand">Open patient screen</Link>
          {r.admission_case_id ? <Link href={`/cases/${r.admission_case_id}`} className="font-medium text-brand">Open admission case</Link> : null}
          {r.admission_id ? <Link href={`/inpatients/${r.admission_id}`} className="font-medium text-brand">Open stay</Link> : null}
        </p>
      </section>
      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        {canManage ? <section className="card p-4"><h2 className="mb-3 text-base font-semibold">Next step</h2><StepForms id={r.id} status={r.status} requestedRupees={r.requested_paise ? String(r.requested_paise / 100) : ''} /></section> : null}
        <section className="card p-4">
          <h2 className="text-base font-semibold">What happened</h2>
          <ol className="mt-2 space-y-2">
            {steps.filter(([, at]) => at).map(([label, at, detail]) => (
              <li key={label} className="border-l-2 border-slate-200 pl-3">
                <span className="block text-sm font-medium">{label}{detail ? <span className="font-normal text-slate-600"> · {detail}</span> : null}</span>
                <span className="block text-xs text-slate-500">{formatDateTimeIST(at)}</span>
              </li>
            ))}
          </ol>
        </section>
      </div>
    </StaffShell>
  );
}
