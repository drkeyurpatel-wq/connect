import { FileSpreadsheet, Search } from 'lucide-react';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { place } from '@/lib/line';
import { btn, cx, Panel } from '@/components/hq/ui';

type Pkg = { id: string; centre_id: string; centre_name: string; procedure_id: string; procedure_name: string; speciality_name: string | null; room_type: string; payer_type: string; amount_paise: number; stay_days: number | null; inclusions: string | null; exclusions: string | null; note: string | null };

const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Scheme' };
/** From the cheapest room to the dearest; others follow by name. */
const ROOM = ['General', 'Twin sharing', 'Private', 'Deluxe', 'Suite', 'ICU'];
const PAYER_ORDER = ['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme'];

/** Package prices for the call centre, counsellors and front desk: find a procedure, see its price by room type and who pays. */
export default async function PackagesPage({ searchParams }: { searchParams: { q?: string; pay?: string } }) {
  const { role, permissions } = await requireStaff();
  const filters = getFilters();
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const pay = PAYER[searchParams.pay ?? ''] ? (searchParams.pay as string) : '';
  let query = createClient().schema('crm').from('package_catalogue')
    .select('id, centre_id, centre_name, procedure_id, procedure_name, speciality_name, room_type, payer_type, amount_paise, stay_days, inclusions, exclusions, note')
    .order('procedure_name').order('amount_paise').limit(2000);
  const centre = role?.centre_id ?? filters.centre; if (centre) query = query.eq('centre_id', centre);
  if (pay) query = query.eq('payer_type', pay);
  if (q) query = query.or(`procedure_name.ilike.%${q.replace(/[%,()]/g, ' ')}%,speciality_name.ilike.%${q.replace(/[%,()]/g, ' ')}%`);
  const { data } = await query;
  const rows = (data ?? []) as Pkg[];
  const byProc = new Map<string, Pkg[]>();
  for (const r of rows) byProc.set(r.procedure_id, [...(byProc.get(r.procedure_id) ?? []), r]);
  const manyCentres = new Set(rows.map((r) => r.centre_id)).size > 1;
  const link = (p: string) => `/packages?${new URLSearchParams({ ...(q ? { q } : {}), ...(p ? { pay: p } : {}) }).toString()}`;

  const rooms = Array.from(new Set(rows.map((r) => r.room_type))).sort((x, y) => (ROOM.indexOf(x) + 1 || 99) - (ROOM.indexOf(y) + 1 || 99) || x.localeCompare(y)); const load = permissions.has('masters.manage');

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="page-title">Package prices</h1><p className="text-grid text-slate-600"><span data-keep-words>{byProc.size}</span> <span>procedures</span></p>
        {load ? <Link href="/packages/import" className={cx(btn(), 'ml-auto')}><FileSpreadsheet className="h-4 w-4" aria-hidden /><span>Load prices from a sheet</span></Link> : null}
      </div>
      <Panel className="mt-3">
        <form className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2" role="search">
          {pay ? <input type="hidden" hidden name="pay" value={pay} /> : null}
          <label className="flex h-10 w-full items-center gap-1.5 rounded-md border border-slate-300 px-2 focus-within:border-brand sm:w-72 lg:h-8"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input name="q" defaultValue={q} placeholder="Procedure or speciality" aria-label="Find a procedure" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none lg:text-grid" /></label>
          <button type="submit" className={btn()}>Find</button>
          <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Who pays">{[['', 'Everyone'], ...PAYER_ORDER.map((k) => [k, PAYER[k]])].map(([k, label]) => <Link key={k || 'all'} href={link(k)} aria-current={pay === k ? 'page' : undefined} className={cx('flex h-10 items-center rounded-md px-2.5 text-grid lg:h-8', pay === k ? 'bg-teal-50 font-semibold text-teal-900 ring-1 ring-inset ring-teal-600' : 'text-slate-700 hover:bg-slate-50')}>{label}</Link>)}</div>
        </form>
        {rows.length === 0 ? (
          <div className="px-4 py-12 text-center"><p className="text-head font-semibold">{q || pay ? 'No package fits this search.' : 'No package prices are loaded yet.'}</p>
            {q || pay ? <Link href="/packages" className={cx(btn(), 'mt-3')}>Show all prices</Link> : load ? <Link href="/packages/import" className={cx(btn(), 'mt-3')}>Load prices from a sheet</Link> : <p className="mt-1 text-grid text-slate-600">Ask the unit head to load them.</p>}</div>
        ) : (
          <div className="overflow-x-auto"><table className="w-full text-grid">
            <thead><tr className="border-b border-line bg-slate-50 text-left text-xs text-slate-600"><th className="min-w-[17rem] px-3 py-2 font-medium">Procedure</th><th className="px-3 py-2 font-medium">Speciality</th><th className="px-3 py-2 text-right font-medium">Usual stay</th>{rooms.map((r) => <th key={r} className="whitespace-nowrap px-3 py-2 text-right font-medium">{r}</th>)}</tr></thead>
            <tbody>{Array.from(byProc.values()).map((list) => {
              const p = list[0]; const inc = list.find((x) => x.inclusions)?.inclusions; const exc = list.find((x) => x.exclusions)?.exclusions;
              return (
                <tr key={p.procedure_id} className="border-b border-line align-top last:border-0 hover:bg-slate-50">
                  <td className="px-3 py-2"><span className="block font-semibold">{p.procedure_name}</span>{inc ? <span className="block text-xs text-slate-600"><span>Includes</span>: <span>{inc}</span></span> : null}{exc ? <span className="block text-xs text-slate-600"><span>Not included</span>: <span>{exc}</span></span> : null}{p.note ? <span className="block text-xs text-slate-500">{p.note}</span> : null}</td>
                  <td className="px-3 py-2 text-slate-700">{p.speciality_name}</td><td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">{p.stay_days ? <><span data-keep-words>{p.stay_days}</span> <span>{p.stay_days === 1 ? 'day' : 'days'}</span></> : '–'}</td>
                  {rooms.map((r) => { const here = list.filter((x) => x.room_type === r).sort((x, y) => PAYER_ORDER.indexOf(x.payer_type) - PAYER_ORDER.indexOf(y.payer_type) || x.centre_name.localeCompare(y.centre_name)); return (
                    <td key={r} className="px-3 py-2 text-right tabular-nums">{here.length === 0 ? <span className="text-slate-400">–</span> : here.map((x) => <span key={x.id} className="block whitespace-nowrap"><b className="font-semibold" data-keep-words>{formatRupees(x.amount_paise)}</b>{pay || (x.payer_type === 'cash' && !manyCentres) ? null : <span className="ml-1.5 text-xs text-slate-500"><span>{PAYER[x.payer_type] ?? x.payer_type}</span>{manyCentres ? <span data-keep-words>, {place(x.centre_name)}</span> : null}</span>}</span>)}</td>); })}
                </tr>);
            })}</tbody>
          </table></div>)}
      </Panel>
    </div>
  );
}
