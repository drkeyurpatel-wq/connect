import { FileSpreadsheet, Search } from 'lucide-react';
import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatRupees } from '@/lib/format';
import { place } from '@/lib/line';
import { addressOf, pageOf, SIZE, textOf } from '@/lib/paged';
import { ListHead, Pager } from '@/components/hq/List';
import { Failed } from '@/components/line/Slip';
import { btn, cx, Panel } from '@/components/hq/ui';

type Pkg = { id: string; centre_id: string; centre_name: string; procedure_id: string; procedure_name: string; speciality_name: string | null; room_type: string; payer_type: string; amount_paise: number; stay_days: number | null; inclusions: string | null; exclusions: string | null; note: string | null };

const PAYER: Record<string, string> = { cash: 'Self-pay', insurance: 'Insurance', corporate: 'Corporate', pmjay: 'PMJAY', other_scheme: 'Scheme' };
/** From the cheapest room to the dearest; others follow by name. */
const ROOM = ['General', 'Twin sharing', 'Private', 'Deluxe', 'Suite', 'ICU'];
const PAYER_ORDER = ['cash', 'insurance', 'corporate', 'pmjay', 'other_scheme'];

type Price = { amount: number; payers: string[]; places: string[] };
type Proc = { id: string; name: string; speciality: string | null; stay: number | null; includes: string | null; without: string | null; note: string | null; rooms: { room: string; prices: Price[] }[] };

/** The prices of one room: each amount once, with who pays it when that makes a difference, and the hospitals when it is not the same everywhere. */
function pricesOf(rows: Pkg[], pay: string): Price[] {
  const centres = new Set(rows.map((x) => x.centre_id)).size; const kinds = new Set(rows.map((x) => x.payer_type)).size;
  const groups = new Map<string, { amount: number; payers: string[]; ids: string[]; places: string[] }>();
  // First the hospitals with the same amount for one payer, then the payers with the same amount in the same hospitals.
  const byPayer = new Map<string, Pkg[]>(); for (const x of rows) { const k = `${x.payer_type}|${x.amount_paise}`; byPayer.set(k, [...(byPayer.get(k) ?? []), x]); }
  for (const list of Array.from(byPayer.values())) {
    const ids = list.map((x) => x.centre_id).sort(); const k = `${list[0].amount_paise}|${ids.join()}`; const g = groups.get(k);
    if (g) g.payers.push(list[0].payer_type); else groups.set(k, { amount: list[0].amount_paise, payers: [list[0].payer_type], ids, places: ids.length === centres ? [] : list.map((x) => place(x.centre_name)).sort() });
  }
  return Array.from(groups.values()).map((g) => ({ amount: g.amount, places: g.places, payers: pay || (g.payers.length === kinds && (kinds > 1 || g.payers[0] === 'cash')) ? [] : g.payers.sort((a, b) => PAYER_ORDER.indexOf(a) - PAYER_ORDER.indexOf(b)) })).sort((a, b) => PAYER_ORDER.indexOf(a.payers[0] ?? 'cash') - PAYER_ORDER.indexOf(b.payers[0] ?? 'cash') || a.amount - b.amount);
}

function Prices({ list, places }: { list: Price[]; places: boolean }) {
  return <>{list.map((x) => (
    <span key={`${x.amount}|${x.payers.join()}`} className="mb-1 block tabular-nums last:mb-0"><b className="block whitespace-nowrap font-semibold" data-keep-words>{formatRupees(x.amount)}</b>
      {x.payers.length > 0 ? <span className="block text-xs text-slate-500">{x.payers.map((p, i) => <span key={p}>{i > 0 ? ', ' : null}<span>{PAYER[p] ?? p}</span></span>)}</span> : null}{places && x.places.length > 0 ? <span className="block text-xs text-slate-500" data-keep-words>{x.places.join(', ')}</span> : null}</span>))}</>;
}
function Notes({ p }: { p: Proc }) {
  return <>{p.includes ? <span className="mt-0.5 block text-xs text-slate-600"><span>Includes</span>: <span>{p.includes}</span></span> : null}{p.without ? <span className="block text-xs text-slate-600"><span>Not included</span>: <span>{p.without}</span></span> : null}{p.note ? <span className="block text-xs text-slate-500">{p.note}</span> : null}</>;
}

/** Package prices for the call centre, counsellors and front desk: find a procedure, see its price by room type and who pays. */
export default async function PackagesPage({ searchParams }: { searchParams: { q?: string; pay?: string; page?: string } }) {
  const { role, permissions } = await requireStaff(); if (!permissions.has('lead.view') && !permissions.has('case.view') && !permissions.has('opd.view')) notFound();
  const q = textOf(searchParams.q); const pay = PAYER[searchParams.pay ?? ''] ? (searchParams.pay as string) : ''; const page = pageOf(searchParams.page); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const { data, error } = await createClient().schema('crm').rpc('price_list', { p_centre: centre, p_pay: pay || null, p_q: q || null, p_page: page, p_size: SIZE });
  const list = (data ?? { total: 0, rooms: [], centres: 0, rows: [] }) as { total: number; rooms: string[]; centres: number; rows: Pkg[] }; const rows = list.rows;
  const byProc = new Map<string, Pkg[]>();
  for (const r of rows) byProc.set(r.procedure_id, [...(byProc.get(r.procedure_id) ?? []), r]);
  const manyCentres = list.centres > 1; const link = (p: string) => addressOf('/packages', { q, pay: p });
  const rooms = [...list.rooms].sort((x, y) => (ROOM.indexOf(x) + 1 || 99) - (ROOM.indexOf(y) + 1 || 99) || x.localeCompare(y)); const load = permissions.has('masters.manage');
  const procs: Proc[] = Array.from(byProc.values()).map((x) => ({ id: x[0].procedure_id, name: x[0].procedure_name, speciality: x[0].speciality_name, stay: x[0].stay_days, includes: x.find((y) => y.inclusions)?.inclusions ?? null, without: x.find((y) => y.exclusions)?.exclusions ?? null, note: x[0].note, rooms: rooms.map((r) => ({ room: r, prices: pricesOf(x.filter((y) => y.room_type === r), pay) })) }));

  return (
    <div>
      <ListHead title="Package prices" note={<><span data-keep-words>{list.total.toLocaleString('en-IN')}</span> <span>{list.total === 1 ? 'procedure' : 'procedures'}</span></>}>
        {load ? <Link href="/packages/import" className={btn()}><FileSpreadsheet className="h-4 w-4" aria-hidden /><span>Load prices from a sheet</span></Link> : null}
      </ListHead>
      <Panel className="mt-3">
        <form className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2" role="search">
          {pay ? <input type="hidden" hidden name="pay" value={pay} /> : null}
          <div className="flex w-full gap-2 sm:w-auto"><label className="flex h-11 min-w-0 flex-1 items-center gap-1.5 rounded-md border border-slate-300 px-2 focus-within:border-brand sm:w-72 sm:flex-none lg:h-8"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input name="q" defaultValue={q} placeholder="Procedure or speciality" aria-label="Find a procedure" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none lg:text-grid" /></label>
          <button type="submit" className={btn()}>Find</button>{q ? <Link href={addressOf('/packages', { pay })} className={btn('quiet')}>Show all</Link> : null}</div>
          <div className="ml-auto flex flex-wrap gap-1" role="group" aria-label="Who pays">{[['', 'Everyone'], ...PAYER_ORDER.map((k) => [k, PAYER[k]])].map(([k, label]) => <Link key={k || 'all'} href={link(k)} aria-current={pay === k ? 'page' : undefined} className={cx('flex h-10 items-center rounded-md px-2.5 text-grid lg:h-8', pay === k ? 'bg-teal-50 font-semibold text-teal-900 ring-1 ring-inset ring-teal-600' : 'text-slate-700 hover:bg-slate-50')}>{label}</Link>)}</div>
        </form>
        {error ? <div className="p-3"><Failed /></div> : rows.length === 0 ? (
          <div className="px-4 py-12 text-center"><p className="text-head font-semibold">{q || pay ? 'No package fits this search.' : 'No package prices are loaded yet.'}</p>
            {q || pay ? <Link href="/packages" className={cx(btn(), 'mt-3')}>Show all prices</Link> : load ? <Link href="/packages/import" className={cx(btn(), 'mt-3')}>Load prices from a sheet</Link> : <p className="mt-1 text-grid text-slate-600">Ask the unit head to load them.</p>}</div>
        ) : (
          <>
            <ul className="divide-y divide-line md:hidden">{procs.map((p) => (
              <li key={p.id} className="px-3 py-3 text-grid"><b className="block text-head font-semibold">{p.name}</b>
                <span className="block text-xs text-slate-600">{p.speciality ? <span>{p.speciality}</span> : null}{p.stay ? <><span>, </span><span>usual stay</span> <span data-keep-words>{p.stay}</span> <span>{p.stay === 1 ? 'day' : 'days'}</span></> : null}</span>
                <dl className="mt-1.5 space-y-1.5">{p.rooms.filter((r) => r.prices.length > 0).map((r) => <div key={r.room} className="flex justify-between gap-3"><dt className="shrink-0 text-slate-600">{r.room}</dt><dd className="min-w-0 text-right"><Prices list={r.prices} places={manyCentres} /></dd></div>)}</dl>
                <Notes p={p} /></li>))}</ul>
            <div className="hidden overflow-x-auto md:block"><table className="w-full text-grid">
              <thead><tr className="border-b border-line bg-slate-50 text-left text-xs text-slate-600"><th className="min-w-[17rem] px-3 py-2 font-medium">Procedure</th><th className="px-3 py-2 font-medium">Speciality</th><th className="whitespace-nowrap px-3 py-2 text-right font-medium">Usual stay</th>{rooms.map((r) => <th key={r} className="whitespace-nowrap px-3 py-2 text-right font-medium">{r}</th>)}</tr></thead>
              <tbody>{procs.map((p) => (
                <tr key={p.id} className="border-b border-line align-top last:border-0 hover:bg-slate-50">
                  <td className="px-3 py-2"><b className="block font-semibold">{p.name}</b><Notes p={p} /></td><td className="px-3 py-2 text-slate-700">{p.speciality}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right tabular-nums text-slate-700">{p.stay ? <><span data-keep-words>{p.stay}</span> <span>{p.stay === 1 ? 'day' : 'days'}</span></> : '–'}</td>
                  {p.rooms.map((r) => <td key={r.room} className="px-3 py-2 text-right tabular-nums">{r.prices.length === 0 ? <span className="text-slate-500">–</span> : <Prices list={r.prices} places={manyCentres} />}</td>)}
                </tr>))}</tbody>
            </table></div>
          </>)}
      </Panel>
      <Pager page={page} size={SIZE} total={list.total} to={(p) => addressOf('/packages', { q, pay, page: p })} />
    </div>
  );
}
