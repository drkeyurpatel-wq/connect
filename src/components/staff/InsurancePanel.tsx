import Link from '@/components/shared/Link';
import { Go } from '@/components/line/Slip';
import { dayWord } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { KIND, STATUS } from '@/lib/insurance';
import { createClient } from '@/lib/supabase/server';

type Req = { id: string; kind: string; status: string; payer_name: string; requested_paise: number | null; approved_paise: number | null; decided_at: string | null; created_at: string };

/** What was asked of the insurer for this patient, and what they answered. Shown only to roles that see approvals. */
export async function InsurancePanel({ caseId, stayId, payerType, canManage }: { caseId?: string; stayId?: string; payerType: string | null; canManage: boolean }) {
  const crm = createClient().schema('crm');
  let q = crm.from('insurance_request_live').select('id, kind, status, payer_name, requested_paise, approved_paise, decided_at, created_at').order('created_at', { ascending: false }).limit(20);
  q = stayId ? q.or(`admission_id.eq.${stayId}${caseId ? `,admission_case_id.eq.${caseId}` : ''}`) : q.eq('admission_case_id', caseId ?? '');
  const { data } = await q; const rows = (data ?? []) as Req[];
  if (payerType === 'cash' && rows.length === 0) return <p className="text-base text-slate-600">The patient pays without insurance.</p>;
  return (
    <section>
      {canManage && payerType !== 'cash' ? <p className="mb-4"><Go href={stayId ? `/cashless/new?stay=${stayId}` : `/cashless/new?case=${caseId}`} kind={rows.length === 0 ? 'main' : 'plain'}>Ask the insurer</Go></p> : null}
      {rows.length === 0 ? <p className="text-base text-slate-600">Nothing was asked of the insurer yet.</p> : (
        <ul className="divide-y divide-slate-200 border-y border-slate-200">{rows.map((r) => (
          <li key={r.id}><Link href={`/cashless/${r.id}`} className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-3 text-base hover:bg-slate-50">
            <span className="min-w-0"><span className="block text-lg font-semibold">{KIND[r.kind] ?? r.kind}</span><span className="text-slate-600" data-keep-words>{r.payer_name}, {dayWord(r.decided_at ?? r.created_at)}</span></span>
            <span className="text-right"><span className={`block font-semibold ${r.status === 'refused' ? 'text-red-700' : r.decided_at ? 'text-teal-800' : 'text-amber-800'}`}>{STATUS[r.status] ?? r.status}</span><span className="block">{r.decided_at && r.status !== 'withdrawn' ? <>{formatRupees(r.approved_paise)} <span className="text-slate-600"><span>of</span> {formatRupees(r.requested_paise)}</span></> : formatRupees(r.requested_paise)}</span></span></Link></li>))}</ul>)}
    </section>
  );
}
