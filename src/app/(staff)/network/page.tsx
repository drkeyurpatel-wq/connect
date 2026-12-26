import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Bar, Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { Table } from '@/components/hq/Table';
import { btn, Chip } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { dayMonth, daysFrom } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { place, plain } from '@/lib/line';
import { ACCOUNT_KIND, REFERRER_KIND } from '@/lib/network';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Referrer = { id: string; centre_name: string; kind: string; full_name: string; clinic_name: string | null; speciality_text: string | null; area: string | null; tier: string; owner_name: string | null; last_visit_at: string | null; next_visit_on: string | null; visit_due: boolean; referrals: number; referrals_90_days: number; last_referral_on: string | null; stopped_sending: boolean; visit_reasons: string[] | null };
type Account = { id: string; centre_name: string; kind: string; name: string; contact_name: string | null; owner_name: string | null; contract_ends_on: string | null; contract_ended: boolean; contract_ending_soon: boolean; leads: number; admissions: number };
type Numbers = { all: number; /** With a reason to go there now. */ next: number; due: number; stopped: number; new: number; sent: number; accounts: number; renew: number };
const SHOWS = ['all', 'due', 'stopped', 'new'];

/** Referring doctors and companies: whom to visit next and why, who stopped sending patients, and which contracts are ending. A search looks at everybody. */
export default async function NetworkPage({ searchParams }: { searchParams: { tab?: string; show?: string; q?: string; page?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('network.view') && !permissions.has('network.manage')) notFound();
  const add = permissions.has('network.manage'); const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page);
  const tab = searchParams.tab === 'accounts' ? 'accounts' : 'referrers'; const show = tab === 'accounts' ? (searchParams.show === 'renew' ? 'renew' : '') : SHOWS.includes(searchParams.show ?? '') ? searchParams.show! : q ? 'all' : '';
  let r = crm.from('referrer_live').select('id, centre_name, kind, full_name, clinic_name, speciality_text, area, tier, owner_name, last_visit_at, next_visit_on, visit_due, referrals, referrals_90_days, last_referral_on, stopped_sending, visit_reasons', { count: 'exact' }).eq('active', true).range(from, to);
  let a = crm.from('corporate_live').select('id, centre_name, kind, name, contact_name, owner_name, contract_ends_on, contract_ended, contract_ending_soon, leads, admissions', { count: 'exact' }).eq('active', true).range(from, to);
  if (centre) { r = r.eq('centre_id', centre); a = a.eq('centre_id', centre); }
  if (show === 'due') r = r.eq('visit_due', true).order('next_visit_on'); if (show === 'stopped') r = r.eq('stopped_sending', true).order('last_referral_on', { ascending: false }); if (show === 'new') r = r.gte('created_at', new Date(Date.now() - 30 * 864e5).toISOString()); if (show === 'all') r = r.order('referrals_90_days', { ascending: false }); if (!show && tab === 'referrers') r = r.gt('visit_points', 0).order('visit_points', { ascending: false }).order('referrals_90_days', { ascending: false });
  if (show === 'renew') a = a.or('contract_ended.is.true,contract_ending_soon.is.true').order('contract_ends_on');
  if (q) { r = r.or(anyHas(['full_name', 'clinic_name', 'area', 'speciality_text'], q)); a = a.or(anyHas(['name', 'contact_name'], q)); }
  const [found, numbers] = await Promise.all([tab === 'referrers' ? r.order('full_name').order('id') : a.order('name').order('id'), crm.rpc('network_numbers', { p_centre: centre })]);
  const n = (numbers.data ?? { all: 0, next: 0, due: 0, stopped: 0, new: 0, sent: 0, accounts: 0, renew: 0 }) as Numbers; const many = !centre;
  const at = (x: { tab?: string; show?: string; page?: number }) => addressOf('/network', { tab: (x.tab ?? tab) === 'accounts' ? 'accounts' : null, show: x.show ?? (show === 'all' && q ? null : show), q: x.tab && x.tab !== tab ? null : q, page: x.page });

  return (
    <div>
      <ListHead title={tab === 'accounts' ? 'Companies' : 'Referring doctors'} note={tab === 'accounts' ? <span>companies and schemes with a contract</span> : <><span data-keep-words>{Number(n.sent).toLocaleString('en-IN')}</span> <span>{Number(n.sent) === 1 ? 'patient sent in the last 90 days' : 'patients sent in the last 90 days'}</span></>}>
        {add ? <Link href={tab === 'accounts' ? '/network/accounts/new' : '/network/referrers/new'} className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>{tab === 'accounts' ? 'Add a company' : 'Add a doctor'}</span></Link> : null}
      </ListHead>
      <Facts items={tab === 'accounts' ? [
        { label: 'Companies', value: n.accounts.toLocaleString('en-IN'), href: at({ show: '' }), on: !show }, { label: 'Contract ended or ending in 60 days', value: n.renew.toLocaleString('en-IN'), tone: n.renew > 0 ? 'bad' : undefined, href: at({ show: 'renew' }), on: show === 'renew' },
      ] : [
        { label: 'To visit next', value: n.next.toLocaleString('en-IN'), href: at({ show: '' }), on: !show }, { label: 'In touch with', value: n.all.toLocaleString('en-IN'), href: at({ show: 'all' }), on: show === 'all' }, { label: 'Planned visit due', value: n.due.toLocaleString('en-IN'), tone: n.due > 0 ? 'bad' : undefined, href: at({ show: 'due' }), on: show === 'due' },
        { label: 'Stopped sending for 90 days', value: n.stopped.toLocaleString('en-IN'), tone: n.stopped > 0 ? 'bad' : undefined, href: at({ show: 'stopped' }), on: show === 'stopped' }, { label: 'New in 30 days', value: n.new.toLocaleString('en-IN'), href: at({ show: 'new' }), on: show === 'new' },
      ]} />
      <Bar>
        <Seg label="Which list" current={tab} items={[{ key: 'referrers', label: 'Referring doctors', href: at({ tab: 'referrers', show: '' }), n: n.all }, { key: 'accounts', label: 'Companies', href: at({ tab: 'accounts', show: '' }), n: n.accounts }]} />
        <Find path="/network" q={q} label={tab === 'accounts' ? 'Company or contact' : 'Doctor, clinic or area'} keep={{ tab: tab === 'accounts' ? tab : null, show }} />
      </Bar>
      {found.error && page === 0 ? <Failed /> : tab === 'referrers' ? (
        <Table rows={(found.data ?? []) as Referrer[]} href={(x) => `/network/referrers/${x.id}`} none={q || (show && show !== 'all') ? 'Nobody fits.' : n.all === 0 ? 'No referring doctors yet.' : 'Nobody needs a visit right now.'} way={!show && !q && n.all > 0 ? <Link href={at({ show: 'all' })} className={btn()}>See all referring doctors</Link> : undefined} cols={[
          { key: 'd', label: 'Doctor', cell: (x) => <span className="block" data-keep-words><b className="font-semibold">{plain(x.full_name)}</b> <span className="text-xs text-slate-500">{x.tier}</span><span className="block text-xs text-slate-500">{[x.clinic_name, x.area, many ? place(x.centre_name) : null].filter(Boolean).join(', ')}</span></span> },
          show ? { key: 'k', label: 'Works as', cell: (x: Referrer) => <span>{x.speciality_text ?? REFERRER_KIND[x.kind] ?? x.kind}</span> } : { key: 'y', label: 'Why now', cell: (x: Referrer) => <span className="block" data-keep-words>{(x.visit_reasons ?? []).map((w, i) => <span key={w} className={i === 0 ? 'block font-medium' : 'block text-xs text-slate-600'}>{w}</span>)}</span> },
          { key: 's', label: 'Sent in 90 days', right: true, cell: (x) => <span><b className="font-semibold" data-keep-words>{x.referrals_90_days}</b><span className="block text-xs text-slate-500"><span data-keep-words>{x.referrals}</span> <span>in all</span></span></span> },
          { key: 'l', label: 'Last sent', right: true, cell: (x) => (x.last_referral_on ? <span className={x.stopped_sending ? 'font-semibold text-red-700' : ''} data-keep-words>{dayMonth(x.last_referral_on)}</span> : '–') },
          { key: 'v', label: 'Last visit', right: true, cell: (x) => (x.last_visit_at ? <span data-keep-words>{dayMonth(x.last_visit_at)}</span> : <span className="text-slate-500">Never</span>) },
          { key: 'n', label: 'Next visit', right: true, cell: (x) => (x.next_visit_on ? <span className={x.visit_due ? 'font-semibold text-red-700' : ''} data-keep-words>{dayMonth(x.next_visit_on)}</span> : '–') },
          { key: 'w', label: 'With', cell: (x) => (x.owner_name ? <span data-keep-words>{plain(x.owner_name)}</span> : <span className="text-slate-500">Nobody yet</span>) },
        ]} />
      ) : (
        <Table rows={(found.data ?? []) as Account[]} href={(x) => `/network/accounts/${x.id}`} none={q || show ? 'No company fits.' : 'No companies yet.'} cols={[
          { key: 'n', label: 'Company', cell: (x) => <span className="block" data-keep-words><b className="font-semibold">{plain(x.name)}</b><span className="block text-xs text-slate-500">{[x.contact_name, many ? place(x.centre_name) : null].filter(Boolean).join(', ')}</span></span> },
          { key: 'k', label: 'Kind', cell: (x) => ACCOUNT_KIND[x.kind] ?? x.kind },
          { key: 'c', label: 'Contract until', cell: (x) => (x.contract_ends_on ? <span className="inline-flex items-center gap-1.5"><span data-keep-words>{dayMonth(x.contract_ends_on)}</span>{x.contract_ended ? <Chip tone="bad">Ended</Chip> : x.contract_ending_soon ? <Chip tone="warn"><span data-keep-words>{daysFrom(x.contract_ends_on)}</span> <span>{daysFrom(x.contract_ends_on) === 1 ? 'day' : 'days'}</span></Chip> : null}</span> : <span className="text-slate-500">None entered</span>) },
          { key: 'l', label: 'Enquiries', right: true, cell: (x) => x.leads }, { key: 'a', label: 'Admitted', right: true, cell: (x) => x.admissions },
          { key: 'w', label: 'With', cell: (x) => (x.owner_name ? <span data-keep-words>{plain(x.owner_name)}</span> : <span className="text-slate-500">Nobody yet</span>) },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
