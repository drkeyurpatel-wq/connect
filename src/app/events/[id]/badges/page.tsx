import Link from 'next/link';
import { notFound } from 'next/navigation';
import QRCode from 'qrcode';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { PrintButton } from '@/components/shared/PrintButton';

type Reg = { id: string; full_name: string; health1_id: string; organisation: string | null; city: string | null; category_name: string | null; registration_number: string | null };
const PAGE = 40;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Badges for registered delegates, four to an A4 sheet, each with the QR code the gate scans. */
export default async function BadgesPage({ params, searchParams }: { params: { id: string }; searchParams: { reg?: string; q?: string; page?: string } }) {
  const { permissions } = await requireStaff();
  const crm = createClient().schema('crm');
  const { data: evRow } = await crm.from('programme_summary').select('id, centre_id, name, start_date, venue_city').eq('id', params.id).maybeSingle();
  const ev = evRow as { id: string; centre_id: string; name: string; start_date: string | null; venue_city: string | null } | null;
  if (!ev) notFound();
  const can = permissions.has('programme.manage');
  const one = searchParams.reg && uuid.test(searchParams.reg) ? searchParams.reg : null;
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  const page = Math.max(1, Number(searchParams.page) || 1);
  let regs: Reg[] = []; let total = 0;
  if (can) {
    let query = crm.from('programme_registration_live').select('id, full_name, health1_id, organisation, city, category_name, registration_number', { count: 'exact' })
      .eq('programme_id', ev.id).eq('status', 'registered').order('full_name').range((page - 1) * PAGE, page * PAGE - 1);
    if (one) query = query.eq('id', one);
    if (q) query = query.ilike('full_name', `%${q.replace(/[%_,()]/g, ' ')}%`);
    const res = await query;
    regs = (res.data ?? []) as Reg[]; total = res.count ?? 0;
    if (regs.length > 0) await crm.rpc('log_read', { p_table: 'programme_registration', p_row_id: one, p_person_id: null, p_centre_id: ev.centre_id });
  }
  const codes = await Promise.all(regs.map((r) => QRCode.toDataURL(`H1EV:${r.id}`, { margin: 1, width: 240, errorCorrectionLevel: 'M' })));
  const pages = Math.max(1, Math.ceil(total / PAGE));
  const link = (p: number) => `/events/${ev.id}/badges?${new URLSearchParams({ ...(q ? { q } : {}), page: String(p) }).toString()}`;

  return (
    <main className="mx-auto max-w-4xl p-4 print:max-w-none print:p-0">
      <div className="print:hidden">
        <Link href={one ? `/events/${ev.id}/delegates/${one}` : `/events/${ev.id}`} className="text-sm font-medium text-brand">‹ {ev.name}</Link>
        <h1 className="mt-2 text-xl font-semibold">Badges</h1>
        {!can ? <p className="mt-4 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot print badges.</p> : (
          <>
            <p className="mt-1 text-sm text-slate-600">Registered delegates only, by name. {total} {total === 1 ? 'badge' : 'badges'}{pages > 1 ? ` · sheet set ${page} of ${pages} (${PAGE} at a time)` : ''}. Four badges print on each A4 sheet.</p>
            <div className="mt-3 flex flex-wrap items-end gap-2">
              {!one ? (
                <form className="flex min-w-0 flex-1 items-end gap-2">
                  <label className="block min-w-0 flex-1"><span className="mb-1 block text-sm font-medium">Find by name</span><input name="q" defaultValue={q} className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" /></label>
                  <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Show</button>
                </form>
              ) : null}
              {regs.length > 0 ? <PrintButton label={regs.length === 1 ? 'Print this badge' : `Print these ${regs.length} badges`} /> : null}
            </div>
            {pages > 1 ? (
              <div className="mt-3 flex gap-2">
                {page > 1 ? <Link href={link(page - 1)} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">‹ Earlier set</Link> : null}
                {page < pages ? <Link href={link(page + 1)} className="flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Next set ›</Link> : null}
              </div>
            ) : null}
            {regs.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No registered delegate matches.</p> : null}
          </>
        )}
      </div>
      <ul className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 print:mt-0 print:grid-cols-2 print:gap-0">
        {regs.map((r, i) => (
          <li key={r.id} className="flex break-inside-avoid flex-col items-center rounded-xl border border-slate-300 bg-white p-5 text-center print:h-[138mm] print:rounded-none print:border-dashed">
            <p className="text-sm font-semibold uppercase tracking-wide text-brand">{ev.name}</p>
            <p className="mt-4 break-words text-2xl font-bold leading-tight">{r.full_name}</p>
            <p className="mt-1 break-words text-sm text-slate-700">{[r.organisation, r.city].filter(Boolean).join(' · ') || '\u00a0'}</p>
            {r.category_name ? <p className="mt-2 rounded-lg bg-slate-900 px-3 py-1 text-sm font-semibold uppercase text-white">{r.category_name}</p> : null}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={codes[i]} alt="" width={150} height={150} className="mt-4" />
            <p className="mt-1 text-xs text-slate-600">{r.registration_number ?? r.health1_id}</p>
            <p className="mt-auto pt-2 text-xs text-slate-500">Health1 Hospitals</p>
          </li>
        ))}
      </ul>
    </main>
  );
}
