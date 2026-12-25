import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration, formatRupees } from '@/lib/format';
import { INSURANCE_COLUMNS, KIND, STATUS, statusTone, type InsuranceRow } from '@/lib/insurance';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

const median = (xs: number[]) => { if (xs.length === 0) return null; const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };

function Row({ r, showMoney }: { r: InsuranceRow; showMoney: boolean }) {
  const edge = r.colour === 'red' ? 'border-l-red-600' : r.colour === 'amber' ? 'border-l-amber-500' : 'border-l-slate-200';
  return (
    <li>
      <Link href={`/cashless/${r.id}`} className={`block rounded-xl border border-l-[6px] border-slate-200 bg-white p-3 hover:border-brand ${edge}`}>
        <span className="flex flex-wrap items-baseline gap-x-2">
          <span className="break-words text-base font-semibold">{r.full_name}</span>
          <span className="text-sm text-slate-600">{r.health1_id}{r.is_training ? ' · practice' : ''}</span>
          <span className={`ml-auto rounded-full px-2.5 py-0.5 text-xs font-semibold ${statusTone(r.status)}`}>{STATUS[r.status] ?? r.status}</span>
        </span>
        <span className="block text-sm text-slate-700">{KIND[r.kind] ?? r.kind} · {r.payer_name}{r.tpa_name ? ` (${r.tpa_name})` : ''}{r.consultant_name ? ` · ${r.consultant_name}` : ''}</span>
        <span className="block text-sm text-slate-600">
          {showMoney && r.requested_paise ? `Asked ${formatRupees(r.requested_paise)}` : ''}
          {showMoney && r.approved_paise !== null && r.decided_at ? ` · approved ${formatRupees(r.approved_paise)}` : ''}
          {r.decided_at ? '' : `${showMoney && r.requested_paise ? ' · ' : ''}${r.status === 'to_send' ? 'not sent yet' : r.status === 'query' ? 'question open' : 'waiting'} for ${formatDuration(r.waiting_seconds)}`}
        </span>
      </Link>
    </li>
  );
}

/** The cashless desk: what is waiting on us, what is waiting on the insurer, what was decided, and how each insurer is doing. */
export default async function CashlessPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('cashless.view');
  const filters = getFilters();
  const decided = searchParams.show === 'decided';
  let rows: InsuranceRow[] = []; let recent: InsuranceRow[] = [];
  if (can) {
    const crm = createClient().schema('crm');
    let q = crm.from('insurance_request_live').select(INSURANCE_COLUMNS).order('created_at', { ascending: true }).limit(500);
    let r = crm.from('insurance_request_live').select(INSURANCE_COLUMNS).gte('created_at', new Date(Date.now() - 30 * 86400000).toISOString()).order('decided_at', { ascending: false }).limit(1000);
    if (filters.centre) { q = q.eq('centre_id', filters.centre); r = r.eq('centre_id', filters.centre); }
    const [open, last30] = await Promise.all([q.in('status', ['to_send', 'sent', 'query']), r]);
    rows = (open.data ?? []) as InsuranceRow[]; recent = (last30.data ?? []) as InsuranceRow[];
  }
  const onUs = rows.filter((r) => r.status === 'to_send' || r.status === 'query');
  const onThem = rows.filter((r) => r.status === 'sent').sort((a, b) => b.waiting_seconds - a.waiting_seconds);
  const done = recent.filter((r) => r.decided_at).slice(0, 100);
  const showMoney = permissions.has('financial.view') || permissions.has('cashless.view');

  // Each insurer over the last 30 days: open now, usual time to answer, questions asked, refusals.
  const byPayer = new Map<string, { name: string; open: number; turn: number[]; queries: number; refused: number; decided: number }>();
  for (const r of [...rows, ...recent]) {
    if (!byPayer.has(r.payer_id)) byPayer.set(r.payer_id, { name: r.payer_name, open: 0, turn: [], queries: 0, refused: 0, decided: 0 });
  }
  for (const r of rows) byPayer.get(r.payer_id)!.open += 1;
  for (const r of recent) {
    const p = byPayer.get(r.payer_id)!;
    if (r.query_at) p.queries += 1;
    if (r.decided_at && r.status !== 'withdrawn') { p.decided += 1; if (r.turnaround_seconds !== null) p.turn.push(r.turnaround_seconds); if (r.status === 'refused') p.refused += 1; }
  }
  const payers = Array.from(byPayer.values()).sort((a, b) => b.open - a.open || a.name.localeCompare(b.name));

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Insurance approvals</h1>
      <p className="mt-1 text-sm text-slate-600">Pre-authorisation, more approval during the stay and final approval, for insurance, TPA and schemes. Kept by hand until ClaimOne is connected.</p>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include insurance approvals.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/cashless" /></div>
          <div className="mt-3 flex gap-2">
            <Link href="/cashless" aria-current={!decided ? 'page' : undefined} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${!decided ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>Open ({rows.length})</Link>
            <Link href="/cashless?show=decided" aria-current={decided ? 'page' : undefined} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${decided ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>Decided, last 30 days ({done.length})</Link>
          </div>
          {decided ? (
            done.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">Nothing was decided in the last 30 days.</p>
              : <ul className="mt-4 space-y-2">{done.map((r) => <Row key={r.id} r={r} showMoney={showMoney} />)}</ul>
          ) : (
            <div className="mt-4 grid gap-4 lg:grid-cols-2">
              <section>
                <h2 className="text-lg font-semibold">Waiting on us ({onUs.length})</h2>
                <p className="text-sm text-slate-600">Requests to send and questions to answer.</p>
                {onUs.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">Nothing is waiting on the desk. Start a request from the admission case or the patient’s stay.</p>
                  : <ul className="mt-2 space-y-2">{onUs.map((r) => <Row key={r.id} r={r} showMoney={showMoney} />)}</ul>}
              </section>
              <section>
                <h2 className="text-lg font-semibold">Waiting on the insurer ({onThem.length})</h2>
                <p className="text-sm text-slate-600">Longest wait first. Red means it is time to chase.</p>
                {onThem.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">No request is with an insurer.</p>
                  : <ul className="mt-2 space-y-2">{onThem.map((r) => <Row key={r.id} r={r} showMoney={showMoney} />)}</ul>}
              </section>
            </div>
          )}
          <section className="mt-6 card overflow-x-auto p-4">
            <h2 className="text-lg font-semibold">By insurer, last 30 days</h2>
            {payers.length === 0 ? <p className="mt-1 text-sm text-slate-600">No request yet.</p> : (
              <table className="mt-2 w-full min-w-[32rem] text-left text-sm">
                <thead className="text-slate-600"><tr><th className="py-2 pr-3 font-medium">Insurer or scheme</th><th className="py-2 pr-3 font-medium">Open now</th><th className="py-2 pr-3 font-medium">Usual time to answer</th><th className="py-2 pr-3 font-medium">Asked a question</th><th className="py-2 font-medium">Refused</th></tr></thead>
                <tbody className="divide-y divide-slate-100">
                  {payers.map((p) => {
                    const m = median(p.turn);
                    return (
                      <tr key={p.name}>
                        <td className="py-2 pr-3 font-medium">{p.name}</td>
                        <td className="py-2 pr-3">{p.open}</td>
                        <td className="py-2 pr-3">{m === null ? '—' : formatDuration(m)}</td>
                        <td className="py-2 pr-3">{p.queries}</td>
                        <td className="py-2">{p.decided ? `${p.refused} of ${p.decided}` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}
          </section>
        </>
      )}
    </StaffShell>
  );
}
