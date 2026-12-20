import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatRupees } from '@/lib/format';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { costPer, type ReturnRow } from '@/lib/marketing';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

/** What each campaign and source brought in for the days chosen: clicks, leads, visits, admissions, spend and cost per lead and per admission. */
export default async function MarketingPage({ searchParams }: { searchParams: { from?: string; to?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('marketing.view');
  const filters = getFilters();
  const today = todayIST();
  const to = searchParams.to ? readDay(searchParams.to) : today;
  const from = searchParams.from ? readDay(searchParams.from) : addDays(to, -29);
  let rows: ReturnRow[] = [];
  if (canView) {
    const { data } = await createClient().schema('crm').rpc('marketing_return', { p_from: from, p_to: to, p_centre: filters.centre ?? null });
    rows = ((data ?? []) as ReturnRow[]).map((r) => ({ ...r, clicks: Number(r.clicks), leads: Number(r.leads), contacted: Number(r.contacted), appointments: Number(r.appointments), visits: Number(r.visits), advised: Number(r.advised), admissions: Number(r.admissions), spend_paise: Number(r.spend_paise) }));
  }
  let alerts: { campaign_id: string; campaign_name: string; alert: string; spend_paise: number; budget_paise: number | null }[] = [];
  if (canView) {
    const { data: a } = await createClient().schema('crm').rpc('marketing_alerts', { p_centre: filters.centre ?? null });
    alerts = (a ?? []) as typeof alerts;
  }
  const behind = (step: string, r?: ReturnRow) => `/marketing/leads?from=${from}&to=${to}&step=${step}${r ? `&source=${r.source_id}${r.campaign_id ? `&campaign=${r.campaign_id}` : ''}&name=${encodeURIComponent(r.campaign_name ?? r.source_name)}` : ''}`;
  const total = rows.reduce((t, r) => ({ leads: t.leads + r.leads, admissions: t.admissions + r.admissions, spend: t.spend + r.spend_paise }), { leads: 0, admissions: 0, spend: 0 });

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Marketing</h1>
        <Link href="/marketing/reviews" className="ml-auto flex h-12 items-center rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Reviews</Link>
        <Link href="/marketing/pages" className="flex h-12 items-center rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Pages</Link>
        {permissions.has('marketing.manage') ? <Link href="/marketing/new" className="flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Add campaign</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include marketing numbers.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/marketing" /></div>
          <form className="mt-3 flex flex-wrap items-end gap-2">
            <label className="block"><span className="mb-1 block text-sm font-medium">From</span><input type="date" name="from" defaultValue={from} max={today} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" /></label>
            <label className="block"><span className="mb-1 block text-sm font-medium">To</span><input type="date" name="to" defaultValue={to} max={today} className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" /></label>
            <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Show</button>
          </form>
          <p className="mt-3 text-sm">{formatDateIST(`${from}T12:00:00+05:30`)} to {formatDateIST(`${to}T12:00:00+05:30`)}. Practice records are left out.</p>
          <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Link href={behind('leads')} className="rounded-xl border border-slate-200 bg-white p-3 hover:border-brand"><span className="block text-2xl font-semibold text-brand underline">{total.leads}</span><span className="block text-sm">Leads</span></Link>
            <Link href={behind('admissions')} className="rounded-xl border border-slate-200 bg-white p-3 hover:border-brand"><span className="block text-2xl font-semibold text-brand underline">{total.admissions}</span><span className="block text-sm">Admissions</span></Link>
            <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="block text-2xl font-semibold">{formatRupees(total.spend)}</span><span className="block text-sm">Spend entered</span></div>
            <div className="rounded-xl border border-slate-200 bg-white p-3"><span className="block text-2xl font-semibold">{costPer(total.spend, total.admissions)}</span><span className="block text-sm">Cost per admission</span></div>
          </div>
          {alerts.length > 0 ? (
            <section className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4">
              <h2 className="text-base font-semibold text-red-900">Needs a look ({alerts.length})</h2>
              <ul className="mt-2 space-y-1">
                {alerts.map((a) => (
                  <li key={`${a.campaign_id}-${a.alert}`}>
                    <Link href={`/marketing/${a.campaign_id}`} className="block rounded-lg bg-white px-3 py-2 text-sm">
                      <span className="font-semibold">{a.campaign_name}</span>{': '}
                      {a.alert === 'over_budget' ? `spent ${formatRupees(Number(a.spend_paise))}, over the budget of ${formatRupees(Number(a.budget_paise))}`
                        : a.alert === 'near_budget' ? `spent ${formatRupees(Number(a.spend_paise))} of ${formatRupees(Number(a.budget_paise))}, close to the budget`
                        : 'no leads in the last 2 days'}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {rows.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No leads and no campaigns in these days.</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => {
                const body = (
                  <>
                    {r.campaign_id
                      ? <Link href={`/marketing/${r.campaign_id}`} className="block break-words text-base font-semibold text-brand underline">{r.campaign_name}</Link>
                      : <span className="block break-words text-base font-semibold">{r.source_name} (no campaign)</span>}
                    {r.campaign_name ? <span className="block text-sm text-slate-600">{r.source_name}{r.short_code ? ` · QR code ${r.short_code}` : ''}</span> : null}
                    <span className="mt-2 grid grid-cols-3 gap-x-3 gap-y-1 text-sm sm:grid-cols-6">
                      {([['Opened', r.clicks, ''], ['Leads', r.leads, 'leads'], ['Spoken to', r.contacted, 'contacted'], ['Appointments', r.appointments, 'appointments'], ['OPD visits', r.visits, 'visits'], ['Admissions', r.admissions, 'admissions']] as [string, number, string][]).map(([label, n, step]) => (
                        step && n > 0
                          ? <Link key={label} href={behind(step, r)} className="rounded-lg hover:bg-slate-100"><span className="block text-lg font-semibold text-brand underline">{n}</span><span className="block text-xs text-slate-600">{label}</span></Link>
                          : <span key={label}><span className="block text-lg font-semibold">{n}</span><span className="block text-xs text-slate-600">{label}</span></span>
                      ))}
                    </span>
                    <span className="mt-2 block text-sm text-slate-800">Spend {formatRupees(r.spend_paise)}{r.budget_paise ? ` of ${formatRupees(Number(r.budget_paise))} budget` : ''} · per lead {costPer(r.spend_paise, r.leads)} · per admission {costPer(r.spend_paise, r.admissions)}</span>
                  </>
                );
                return (
                  <li key={`${r.campaign_id ?? 'none'}-${r.source_id}`}>
                    <div className="rounded-xl border border-slate-200 bg-white p-4">{body}</div>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
