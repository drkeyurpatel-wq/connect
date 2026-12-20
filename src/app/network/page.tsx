import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { ACCOUNT_KIND, REFERRER_KIND } from '@/lib/network';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Referrer = { id: string; centre_name: string; kind: string; full_name: string; clinic_name: string | null; speciality_text: string | null; area: string | null; tier: string; owner_name: string | null; active: boolean; created_at: string; last_visit_at: string | null; next_visit_on: string | null; visit_due: boolean; referrals: number; referrals_90_days: number; last_referral_on: string | null; stopped_sending: boolean };
type Account = { id: string; centre_name: string; kind: string; name: string; contact_name: string | null; owner_name: string | null; active: boolean; contract_title: string | null; contract_ends_on: string | null; contract_ended: boolean; contract_ending_soon: boolean; leads: number; admissions: number };
const day = (d: string | null) => (d ? formatDateIST(`${d.slice(0, 10)}T12:00:00+05:30`) : '');

/** Network: referring doctors and corporate accounts, with who needs a visit and which contracts are ending. */
export default async function NetworkPage({ searchParams }: { searchParams: { tab?: string; show?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canSee = permissions.has('network.view') || permissions.has('network.manage');
  const canAdd = permissions.has('network.manage');
  const filters = getFilters();
  const tab = searchParams.tab === 'accounts' ? 'accounts' : 'referrers';
  const show = ['due', 'stopped', 'new'].includes(searchParams.show ?? '') ? (searchParams.show as string) : 'all';
  const q = (searchParams.q ?? '').trim().replace(/[%,()]/g, ' ').slice(0, 60);
  const crm = createClient().schema('crm');
  let referrers: Referrer[] = []; let accounts: Account[] = [];
  if (canSee) {
    let rq = crm.from('referrer_live').select('id, centre_name, kind, full_name, clinic_name, speciality_text, area, tier, owner_name, active, created_at, last_visit_at, next_visit_on, visit_due, referrals, referrals_90_days, last_referral_on, stopped_sending').eq('active', true).order('full_name').limit(500);
    let aq = crm.from('corporate_live').select('id, centre_name, kind, name, contact_name, owner_name, active, contract_title, contract_ends_on, contract_ended, contract_ending_soon, leads, admissions').eq('active', true).order('name').limit(500);
    if (filters.centre) { rq = rq.eq('centre_id', filters.centre); aq = aq.eq('centre_id', filters.centre); }
    const [r, a] = await Promise.all([rq, aq]);
    referrers = (r.data ?? []) as Referrer[]; accounts = (a.data ?? []) as Account[];
  }
  const monthStart = new Date(Date.now() - 30 * 864e5).toISOString();
  const counts = { all: referrers.length, due: referrers.filter((r) => r.visit_due).length, stopped: referrers.filter((r) => r.stopped_sending).length, new: referrers.filter((r) => r.created_at > monthStart).length };
  const sent = referrers.reduce((t, r) => t + r.referrals_90_days, 0);
  const shown = referrers.filter((r) => (show === 'due' ? r.visit_due : show === 'stopped' ? r.stopped_sending : show === 'new' ? r.created_at > monthStart : true))
    .filter((r) => !q || `${r.full_name} ${r.clinic_name ?? ''} ${r.area ?? ''}`.toLowerCase().includes(q.toLowerCase()));
  const renewals = accounts.filter((a) => a.contract_ending_soon || a.contract_ended).length;
  const tabLink = (key: string, label: string) => <Link href={`/network?tab=${key}`} className={`flex h-11 items-center rounded-lg border px-4 text-sm font-medium ${tab === key ? 'border-brand bg-brand text-brand-fg' : 'border-slate-300 bg-white'}`}>{label}</Link>;
  const count = (key: string, n: number, label: string, warn = false) => (
    <Link href={`/network?show=${key}`} className={`rounded-xl border bg-white p-3 ${show === key ? 'border-brand' : 'border-slate-200'}`}>
      <span className={`block text-2xl font-semibold underline ${warn && n > 0 ? 'text-red-700' : 'text-brand'}`}>{n}</span><span className="block text-sm">{label}</span>
    </Link>
  );
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Network</h1>
        {canAdd ? <Link href={tab === 'accounts' ? '/network/accounts/new' : '/network/referrers/new'} className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">{tab === 'accounts' ? 'Add account' : 'Add referrer'}</Link> : null}
      </div>
      {!canSee ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the network.</p> : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/network" /></div>
          <nav className="mt-3 flex flex-wrap gap-2" aria-label="Which list">{tabLink('referrers', `Referring doctors (${referrers.length})`)}{tabLink('accounts', `Corporate accounts (${accounts.length})`)}</nav>
          {tab === 'referrers' ? (
            <>
              <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                {count('all', counts.all, 'In touch')}
                {count('due', counts.due, 'Visit due', true)}
                {count('stopped', counts.stopped, 'Stopped sending in 90 days', true)}
                {count('new', counts.new, 'New in 30 days')}
              </div>
              <p className="mt-2 text-sm text-slate-700">{sent} {sent === 1 ? 'patient' : 'patients'} referred in the last 90 days. Practice records are left out.</p>
              <form className="mt-3 flex gap-2">
                {show !== 'all' ? <input type="hidden" name="show" value={show} /> : null}
                <input name="q" defaultValue={q} placeholder="Search by name, clinic or area" className="h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm" />
                <button type="submit" className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-semibold">Search</button>
              </form>
              {shown.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{referrers.length === 0 ? 'No referring doctors yet.' : 'Nobody matches.'}</p> : (
                <ul className="mt-4 space-y-2">
                  {shown.map((r) => (
                    <li key={r.id}>
                      <Link href={`/network/referrers/${r.id}`} className={`block rounded-xl border bg-white p-4 ${r.visit_due || r.stopped_sending ? 'border-red-300' : 'border-slate-200'}`}>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="break-words text-base font-semibold">{r.full_name}</span>
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-semibold">{r.tier}</span>
                          {r.visit_due ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Visit due</span> : null}
                          {r.stopped_sending ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Stopped sending</span> : null}
                        </span>
                        <span className="block text-sm text-slate-600">{[REFERRER_KIND[r.kind], r.speciality_text, r.clinic_name, r.area].filter(Boolean).join(' · ')}</span>
                        <span className="block text-sm text-slate-800">{r.referrals} referred, {r.referrals_90_days} in 90 days{r.last_referral_on ? ` · last ${day(r.last_referral_on)}` : ''} · {r.last_visit_at ? `visited ${day(r.last_visit_at)}` : 'never visited'}{r.next_visit_on ? ` · next visit ${day(r.next_visit_on)}` : ''}{r.owner_name ? ` · with ${r.owner_name}` : ''}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : (
            <>
              <p className="mt-3 text-sm text-slate-700">{renewals > 0 ? `${renewals} ${renewals === 1 ? 'contract needs' : 'contracts need'} renewal.` : 'No contract needs renewal in the next 60 days.'}</p>
              {accounts.length === 0 ? <p className="mt-4 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No corporate accounts yet.</p> : (
                <ul className="mt-4 space-y-2">
                  {accounts.map((a) => (
                    <li key={a.id}>
                      <Link href={`/network/accounts/${a.id}`} className={`block rounded-xl border bg-white p-4 ${a.contract_ended || a.contract_ending_soon ? 'border-red-300' : 'border-slate-200'}`}>
                        <span className="flex flex-wrap items-center gap-2">
                          <span className="break-words text-base font-semibold">{a.name}</span>
                          {a.contract_ended ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Contract ended</span> : a.contract_ending_soon ? <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">Contract ends soon</span> : null}
                        </span>
                        <span className="block text-sm text-slate-600">{ACCOUNT_KIND[a.kind]} · {a.centre_name}{a.contact_name ? ` · ${a.contact_name}` : ''}</span>
                        <span className="block text-sm text-slate-800">{a.contract_ends_on ? `Contract to ${day(a.contract_ends_on)}` : 'No contract entered'} · {a.leads} {a.leads === 1 ? 'enquiry' : 'enquiries'} · {a.admissions} admitted{a.owner_name ? ` · with ${a.owner_name}` : ''}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </>
      )}
    </StaffShell>
  );
}
