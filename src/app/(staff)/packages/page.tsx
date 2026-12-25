import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Pkg = { id: string; centre_id: string; centre_name: string; procedure_id: string; procedure_name: string; speciality_name: string | null; room_type: string; payer_type: string; amount_paise: number; stay_days: number | null; inclusions: string | null; exclusions: string | null; note: string | null };

const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Scheme' };
const PAYER_ORDER = ['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme'];

/** Package prices for the call centre, counsellors and front desk: find a procedure, see its price by room type and who pays. */
export default async function PackagesPage({ searchParams }: { searchParams: { q?: string; pay?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const filters = getFilters();
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const pay = PAYER[searchParams.pay ?? ''] ? (searchParams.pay as string) : '';
  let query = createClient().schema('crm').from('package_catalogue')
    .select('id, centre_id, centre_name, procedure_id, procedure_name, speciality_name, room_type, payer_type, amount_paise, stay_days, inclusions, exclusions, note')
    .order('procedure_name').order('amount_paise').limit(2000);
  if (filters.centre) query = query.eq('centre_id', filters.centre);
  if (pay) query = query.eq('payer_type', pay);
  if (q) query = query.or(`procedure_name.ilike.%${q.replace(/[%,()]/g, ' ')}%,speciality_name.ilike.%${q.replace(/[%,()]/g, ' ')}%`);
  const { data } = await query;
  const rows = (data ?? []) as Pkg[];
  const byProc = new Map<string, Pkg[]>();
  for (const r of rows) byProc.set(r.procedure_id, [...(byProc.get(r.procedure_id) ?? []), r]);
  const manyCentres = new Set(rows.map((r) => r.centre_id)).size > 1;
  const link = (p: string) => `/packages?${new URLSearchParams({ ...(q ? { q } : {}), ...(p ? { pay: p } : {}) }).toString()}`;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <div>
          <h1 className="page-title">Package prices</h1>
          <p className="mt-1 text-sm text-slate-600">What a procedure costs, by room type and who pays. Tell the patient what is included and what is not.</p>
        </div>
        {permissions.has('masters.manage') ? <Link href="/packages/import" className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Load prices from a sheet</Link> : null}
      </div>
      <form className="mt-3 flex gap-2" role="search">
        {pay ? <input type="hidden" hidden name="pay" value={pay} /> : null}
        <input name="q" defaultValue={q} placeholder="Procedure or speciality, for example knee" aria-label="Find a procedure" className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-base" />
        <button type="submit" className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
      </form>
      <div className="mt-3"><FilterBar fields={['centre']} path="/packages" /></div>
      <div className="mt-3 flex flex-wrap gap-2">
        {[['', 'Everyone'], ...PAYER_ORDER.map((k) => [k, PAYER[k]])].map(([k, label]) => (
          <Link key={k || 'all'} href={link(k)} aria-current={pay === k ? 'page' : undefined}
            className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${pay === k ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label}</Link>
        ))}
      </div>
      {rows.length === 0 ? (
        <p className="mt-4 card p-5 text-base text-slate-700">
          {q || pay ? 'No package matches. Try another word, or "Everyone".' : 'No package prices are loaded yet.'}
          {!q && !pay && permissions.has('masters.manage') ? <> <Link href="/packages/import" className="font-medium text-brand underline">Load them from a sheet</Link>, or add them one by one in Settings → Package prices.</> : null}
          {!q && !pay && !permissions.has('masters.manage') ? ' Ask the unit head to load them.' : null}
        </p>
      ) : (
        <ul className="mt-4 space-y-3">
          {Array.from(byProc.values()).map((list) => {
            const p = list[0];
            const low = Math.min(...list.map((x) => x.amount_paise));
            const inc = list.find((x) => x.inclusions)?.inclusions; const exc = list.find((x) => x.exclusions)?.exclusions;
            return (
              <li key={p.procedure_id} className="card p-4">
                <div className="flex flex-wrap items-baseline gap-x-3">
                  <h2 className="text-lg font-semibold">{p.procedure_name}</h2>
                  <span className="text-sm text-slate-600">{[p.speciality_name, p.stay_days ? `usual stay ${p.stay_days} ${p.stay_days === 1 ? 'day' : 'days'}` : null].filter(Boolean).join(' · ')}</span>
                  <span className="ml-auto text-sm font-medium text-brand">from {formatRupees(low)}</span>
                </div>
                <div className="mt-2 overflow-x-auto">
                  <table className="w-full min-w-[20rem] text-left text-sm">
                    <thead className="text-slate-600"><tr>{manyCentres ? <th className="py-1.5 pr-3 font-medium">Centre</th> : null}<th className="py-1.5 pr-3 font-medium">Room</th><th className="py-1.5 pr-3 font-medium">Who pays</th><th className="py-1.5 text-right font-medium">Price</th></tr></thead>
                    <tbody className="divide-y divide-slate-100">
                      {list.sort((a, b) => a.centre_name.localeCompare(b.centre_name) || PAYER_ORDER.indexOf(a.payer_type) - PAYER_ORDER.indexOf(b.payer_type) || a.amount_paise - b.amount_paise).map((x) => (
                        <tr key={x.id}>
                          {manyCentres ? <td className="py-1.5 pr-3">{x.centre_name.replace(/^Health1 /, '')}</td> : null}
                          <td className="py-1.5 pr-3">{x.room_type}</td>
                          <td className="py-1.5 pr-3">{PAYER[x.payer_type] ?? x.payer_type}</td>
                          <td className="py-1.5 text-right font-semibold">{formatRupees(x.amount_paise)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                {inc || exc || p.note ? (
                  <div className="mt-2 space-y-1 text-sm">
                    {inc ? <p><span className="font-medium">Includes:</span> {inc}</p> : null}
                    {exc ? <p><span className="font-medium">Not included:</span> {exc}</p> : null}
                    {p.note ? <p className="text-slate-600">{p.note}</p> : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </StaffShell>
  );
}
