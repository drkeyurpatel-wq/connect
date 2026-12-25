import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Quiet, quietLink } from '@/components/line/Group';
import { Back, Facts, HeadSlip } from '@/components/line/HeadSlip';
import { DueText, Stub } from '@/components/line/Slip';
import { clock, dayWord, dueOf } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, OPEN, STATUS, type InsuranceRow } from '@/lib/insurance';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { RequestStep, Withdraw } from '../Forms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One request to an insurer: the next step, the amounts, and what happened so far. */
export default async function CashlessRequestPage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }] = await Promise.all([crm.from('insurance_request_live').select(INSURANCE_COLUMNS).eq('id', params.id).maybeSingle(), crm.rpc('log_read', { p_table: 'insurance_request', p_row_id: params.id, p_person_id: null, p_centre_id: null })]);
  const r = data as InsuranceRow | null;
  if (!r) notFound();
  const open = OPEN.includes(r.status); const can = permissions.has('cashless.manage') && open; const due = open ? dueOf(r.due_at, r.colour) : null;
  const steps = ([['Started', r.created_at], ['Sent to the insurer', r.sent_at, r.claim_ref], ['They asked a question', r.query_at, r.query_text], ['We answered', r.answered_at], [r.status === 'withdrawn' ? 'Taken back' : STATUS[r.status] ?? 'Answered', r.decided_at, r.note]] as [string, string | null, string?][]).filter(([, at]) => at);
  return (
    <div>
      <Back href="/cashless">Insurance</Back>
      <HeadSlip stub={<Stub ticket={null} icon="insurance" tone={due?.tone} />} person={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training}
        side={<p className="text-base"><span className="block text-2xl font-bold">{formatRupees(r.decided_at && r.status !== 'withdrawn' ? r.approved_paise : r.requested_paise)}</span><span className="text-slate-600">{r.decided_at && r.status !== 'withdrawn' ? <><span>approved of</span> {formatRupees(r.requested_paise)}</> : <span>asked</span>}</span></p>}>
        <p className="text-lg font-semibold"><span>{KIND[r.kind] ?? r.kind}</span><span data-keep-words>, {r.payer_name}{r.tpa_name ? `, ${r.tpa_name}` : ''}</span></p>
        <p className="text-base"><span className={r.status === 'refused' ? 'font-semibold text-red-700' : 'font-semibold text-teal-800'}>{STATUS[r.status] ?? r.status}</span>{due ? <>, <DueText due={due} /></> : null}</p>
      </HeadSlip>
      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-6">
          {can ? <section className="rounded-lg border-2 border-teal-700 p-4"><RequestStep key={r.status} id={r.id} status={r.status} asked={r.requested_paise ? String(r.requested_paise / 100) : ''} question={r.query_text} /></section> : null}
          {can ? <details className="rounded-lg border border-slate-300 p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">We do not need it any more</summary><div className="mt-4"><Withdraw id={r.id} /></div></details> : null}
          {!open ? <p className="text-base text-slate-600">This request is finished.</p> : !can ? <p className="text-base text-slate-600">The insurance desk is working on it.</p> : null}
        </div>
        <div className="min-w-0 space-y-6">
          <ol className="divide-y divide-slate-200 border-y border-slate-200">{steps.map(([label, at, more]) => <li key={label} className="flex flex-wrap justify-between gap-x-6 py-2.5 text-base"><span className="min-w-0"><span className="font-semibold">{label}</span>{more ? <span className="block break-words" data-keep-words>{more}</span> : null}</span><span className="text-slate-600" data-keep-words>{dayWord(at)}, {clock(at as string)}</span></li>)}</ol>
          <Facts rows={[['Doctor', r.consultant_name], ['Hospital', r.centre_name]]} />
          <Quiet>{r.admission_case_id && permissions.has('case.view') ? <Link href={`/cases/${r.admission_case_id}`} className={quietLink}>Surgery patient’s page</Link> : null}{r.admission_id && permissions.has('bed.view') ? <Link href={`/inpatients/${r.admission_id}`} className={quietLink}>Open the stay</Link> : null}</Quiet>
        </div>
      </div>
    </div>
  );
}
