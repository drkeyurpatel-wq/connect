import { notFound } from 'next/navigation';
import { Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Bar, Facts, Find, ListHead, Pager } from '@/components/hq/List';
import { Seg } from '@/components/hq/Seg';
import { PatientCell, Table } from '@/components/hq/Table';
import { btn } from '@/components/hq/ui';
import { Failed } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { dayMonth } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { formatRupeesShort } from '@/lib/format';
import { tierStyle } from '@/lib/loyalty';
import { addressOf, anyHas, pageOf, rowsOf, SIZE, textOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';

type Card = { id: string; card_no: string; ends_on: string; days_left: number; holder_name: string; holder_health1_id: string; tier_name: string; tier_colour: string; members: number; max_members: number; points: number };
type Numbers = { live: number; due: number; ended: number; tiers: Record<string, number>; members: number; saved: number };
const plus = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

/** Loyalty cards: how many families hold each tier, which cards end soon, and every card. The database counts and searches. */
export default async function LoyaltyPage({ searchParams }: { searchParams: { tier?: string; show?: string; q?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('loyalty.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const q = textOf(searchParams.q); const page = pageOf(searchParams.page); const [from, to] = rowsOf(page); const crm = createClient().schema('crm'); const today = todayIST();
  const show = searchParams.show === 'due' || searchParams.show === 'expired' ? searchParams.show : 'live';
  let list = crm.from('loyalty_card_live').select('id, card_no, ends_on, days_left, holder_name, holder_health1_id, tier_name, tier_colour, members, max_members, points', { count: 'exact' }).order('ends_on').order('card_no').range(from, to);
  list = show === 'expired' ? list.neq('status', 'cancelled').or(`status.eq.expired,ends_on.lt.${today}`) : list.eq('status', 'active').gte('ends_on', today);
  if (show === 'due') list = list.lte('ends_on', plus(today, 30));
  if (centre) list = list.eq('centre_id', centre);
  if (searchParams.tier) list = list.eq('tier_code', searchParams.tier);
  if (q) list = list.or(anyHas(['holder_name', 'card_no', 'holder_health1_id'], q));
  const [found, numbers, kinds] = await Promise.all([list, crm.rpc('loyalty_numbers', { p_centre: centre }), crm.from('loyalty_tier').select('code, name, colour').eq('active', true).is('deleted_at', null).order('rank'),
    crm.rpc('log_read', { p_table: 'loyalty_card', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const n = (numbers.data ?? { live: 0, due: 0, ended: 0, tiers: {}, members: 0, saved: 0 }) as Numbers; const tiers = (kinds.data ?? []) as { code: string; name: string; colour: string }[]; const rows = (found.data ?? []) as Card[]; const tier = tiers.find((t) => t.code === searchParams.tier)?.code ?? null;
  const at = (x: { show?: string; tier?: string | null; page?: number }) => addressOf('/loyalty', { show: (x.show ?? show) === 'live' ? null : x.show ?? show, tier: x.tier === undefined ? tier : x.tier, q, page: x.page });

  return (
    <div>
      <ListHead title="Loyalty cards" note={<><span data-keep-words>{n.members.toLocaleString('en-IN')}</span> <span>{n.members === 1 ? 'person on the cards in use' : 'people on the cards in use'}</span></>}>
        {permissions.has('loyalty.manage') ? <Link href="/loyalty/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Issue a card</span></Link> : null}
      </ListHead>
      <Facts items={[
        ...tiers.map((t) => ({ label: t.name, value: (n.tiers[t.code] ?? 0).toLocaleString('en-IN'), note: 'families', href: at({ show: 'live', tier: tier === t.code ? null : t.code }), on: tier === t.code })),
        { label: 'Ending in 30 days', value: n.due.toLocaleString('en-IN'), note: 'to renew', tone: n.due > 0 ? 'warn' as const : undefined, href: at({ show: 'due', tier: null }), on: show === 'due' && !tier },
        ...(permissions.has('financial.view') ? [{ label: 'Saved by families', value: formatRupeesShort(Number(n.saved)), note: 'discounts and points' }] : []),
      ]} />
      <Bar>
        <Seg label="Cards" current={show} items={[{ key: 'live', label: 'In use', href: at({ show: 'live' }), n: n.live }, { key: 'due', label: 'Ending in 30 days', href: at({ show: 'due' }), n: n.due }, { key: 'expired', label: 'Ended', href: at({ show: 'expired' }), n: n.ended }]} />
        <Find path="/loyalty" q={q} label="Name, Health1 ID or card number" keep={{ show: show === 'live' ? null : show, tier }} />
      </Bar>
      {found.error && page === 0 ? <Failed /> : (
        <Table rows={rows} href={(c) => `/loyalty/${c.id}`} none={q || tier || show !== 'live' ? 'No card fits.' : 'No loyalty cards yet. Open a patient and choose “Give a loyalty card”.'} cols={[
          { key: 'p', label: 'Family', cell: (c) => <PatientCell name={c.holder_name} h1={c.holder_health1_id} /> },
          { key: 't', label: 'Card', cell: (c) => <span className="inline-flex items-center gap-2"><span className={`rounded px-1.5 py-px text-xs font-medium ${tierStyle(c.tier_colour).badge}`}>{c.tier_name}</span><span className="text-slate-600" data-keep-words>{c.card_no}</span></span> },
          { key: 'm', label: 'On the card', right: true, cell: (c) => <span data-keep-words>{c.members} / {c.max_members}</span> },
          { key: 'o', label: 'Points', right: true, cell: (c) => c.points.toLocaleString('en-IN') },
          { key: 'e', label: 'Valid until', right: true, cell: (c) => <span className={c.days_left < 0 ? 'font-semibold text-red-700' : c.days_left <= 30 ? 'font-semibold text-amber-800' : ''}><span data-keep-words>{dayMonth(c.ends_on)}</span>{c.days_left < 0 ? <span className="block text-xs">Ended</span> : null}</span> },
        ]} />)}
      <Pager page={page} size={SIZE} total={found.count ?? 0} to={(p) => at({ page: p })} />
    </div>
  );
}
