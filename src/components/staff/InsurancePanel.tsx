import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { formatRupees } from '@/lib/format';
import { KIND, STATUS, statusTone } from '@/lib/insurance';

type Req = { id: string; kind: string; status: string; payer_name: string; requested_paise: number | null; approved_paise: number | null; decided_at: string | null };

/** Insurance requests for an admission case or a stay, with a way to start one. Shown only to roles that see approvals. */
export async function InsurancePanel({ caseId, stayId, payerType, canManage }: { caseId?: string; stayId?: string; payerType: string | null; canManage: boolean }) {
  const crm = createClient().schema('crm');
  let q = crm.from('insurance_request_live').select('id, kind, status, payer_name, requested_paise, approved_paise, decided_at').order('created_at', { ascending: false }).limit(20);
  q = stayId ? q.or(`admission_id.eq.${stayId}${caseId ? `,admission_case_id.eq.${caseId}` : ''}`) : q.eq('admission_case_id', caseId ?? '');
  const { data } = await q;
  const rows = (data ?? []) as Req[];
  const cash = payerType === 'cash';
  if (rows.length === 0 && (cash || !canManage)) return null;
  const href = stayId ? `/cashless/new?stay=${stayId}` : `/cashless/new?case=${caseId}`;
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">Insurance approval</h2>
      {rows.length === 0 ? <p className="mt-1 text-sm text-slate-600">No request yet.</p> : (
        <ul className="mt-2 space-y-2">
          {rows.map((r) => (
            <li key={r.id}>
              <Link href={`/cashless/${r.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand">
                <span className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold">{KIND[r.kind] ?? r.kind} · {r.payer_name}</span>
                  <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>{STATUS[r.status] ?? r.status}</span>
                </span>
                <span className="block text-sm text-slate-700">Asked {formatRupees(r.requested_paise)}{r.decided_at && r.status !== 'withdrawn' ? ` · approved ${formatRupees(r.approved_paise)}` : ''}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {canManage && !cash ? <Link href={href} className="mt-3 inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Start a request</Link> : null}
    </section>
  );
}
