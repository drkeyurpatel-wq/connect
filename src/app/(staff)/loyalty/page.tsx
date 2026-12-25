import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatRupees } from '@/lib/format';
import { tierStyle } from '@/lib/loyalty';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Card = {
  id: string; card_no: string; status: string; ends_on: string; days_left: number; holder_person_id: string; holder_name: string; holder_health1_id: string;
  tier_code: string; tier_name: string; tier_colour: string; members: number; points: number; spend_12m_paise: number; saved_paise: number; centre_id: string;
};

/** Loyalty cards: how many families hold each tier, which cards end soon, and every card with its use. */
export default async function LoyaltyPage({ searchParams }: { searchParams: { tier?: string; show?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('loyalty.view');
  const canManage = permissions.has('loyalty.manage');
  const filters = getFilters();
  const q = (searchParams.q ?? '').trim().slice(0, 60);
  let cards: Card[] = [];
  let tiers: { code: string; name: string; colour: string }[] = [];
  if (can) {
    const crm = createClient().schema('crm');
    let cq = crm.from('loyalty_card_live')
      .select('id, card_no, status, ends_on, days_left, holder_person_id, holder_name, holder_health1_id, tier_code, tier_name, tier_colour, members, points, spend_12m_paise, saved_paise, centre_id')
      .neq('status', 'cancelled').order('ends_on').limit(1000);
    if (filters.centre) cq = cq.eq('centre_id', filters.centre);
    const [c, t] = await Promise.all([cq, crm.from('loyalty_tier').select('code, name, colour').eq('active', true).is('deleted_at', null).order('rank')]);
    cards = (c.data ?? []) as Card[];
    tiers = (t.data ?? []) as { code: string; name: string; colour: string }[];
    if (cards.length > 0) await crm.rpc('log_read', { p_table: 'loyalty_card', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const live = cards.filter((c) => c.status === 'active' && c.days_left >= 0);
  const dueSoon = live.filter((c) => c.days_left <= 30);
  const expired = cards.filter((c) => c.status === 'expired' || c.days_left < 0);
  let shown = searchParams.show === 'due' ? dueSoon : searchParams.show === 'expired' ? expired : live;
  if (searchParams.tier) shown = shown.filter((c) => c.tier_code === searchParams.tier);
  if (q) { const n = q.toLowerCase(); shown = shown.filter((c) => c.holder_name.toLowerCase().includes(n) || c.card_no.toLowerCase().includes(n) || c.holder_health1_id.toLowerCase().includes(n)); }
  const heading = searchParams.show === 'due' ? 'Ending in the next 30 days' : searchParams.show === 'expired' ? 'Ended, not renewed' : 'Cards in use';
  const tile = 'card block p-4 hover:border-brand';

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Loyalty cards</h1>
        {canManage ? <Link href="/loyalty/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Issue a card</Link> : null}
      </div>
      {!can ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include loyalty cards.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre']} path="/loyalty" /></div>
          <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {tiers.map((t) => (
              <Link key={t.code} href={`/loyalty?tier=${t.code}`} className={tile}>
                <span className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-semibold ${tierStyle(t.colour).badge}`}>{t.name}</span>
                <span className="mt-1 block text-3xl font-semibold">{live.filter((c) => c.tier_code === t.code).length}</span>
                <span className="block text-sm text-slate-600">families</span>
              </Link>
            ))}
            <Link href="/loyalty?show=due" className={tile}>
              <span className="block text-sm font-medium text-slate-700">Ending in 30 days</span>
              <span className={`mt-1 block text-3xl font-semibold ${dueSoon.length ? 'text-amber-700' : ''}`}>{dueSoon.length}</span>
              <span className="block text-sm text-slate-600">to renew</span>
            </Link>
            <Link href="/loyalty?show=expired" className={tile}>
              <span className="block text-sm font-medium text-slate-700">Ended</span>
              <span className="mt-1 block text-3xl font-semibold">{expired.length}</span>
              <span className="block text-sm text-slate-600">not renewed</span>
            </Link>
            <Link href="/loyalty" className={tile}>
              <span className="block text-sm font-medium text-slate-700">Members covered</span>
              <span className="mt-1 block text-3xl font-semibold">{live.reduce((s, c) => s + c.members, 0)}</span>
              <span className="block text-sm text-slate-600">people</span>
            </Link>
            <Link href="/loyalty" className={tile}>
              <span className="block text-sm font-medium text-slate-700">Saved by families</span>
              <span className="mt-1 block text-2xl font-semibold">{formatRupees(live.reduce((s, c) => s + Number(c.saved_paise), 0))}</span>
              <span className="block text-sm text-slate-600">discounts and points</span>
            </Link>
          </div>

          <div className="mt-6 flex flex-wrap items-end gap-3">
            <h2 className="text-base font-semibold">{heading}{searchParams.tier ? ` · ${tiers.find((t) => t.code === searchParams.tier)?.name ?? ''}` : ''} ({shown.length})</h2>
            {searchParams.tier || searchParams.show ? <Link href="/loyalty" className="text-sm font-medium text-brand">Show all cards in use</Link> : null}
            <form className="ml-auto flex w-full gap-2 sm:w-auto">
              {searchParams.show ? <input type="hidden" hidden name="show" value={searchParams.show} /> : null}
              {searchParams.tier ? <input type="hidden" hidden name="tier" value={searchParams.tier} /> : null}
              <input name="q" defaultValue={q} placeholder="Name, Health1 ID or card number" className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base sm:w-72" />
              <button type="submit" className="h-11 rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Find</button>
            </form>
          </div>
          {shown.length === 0 ? (
            <p className="mt-2 card p-4 text-sm text-slate-600">
              {cards.length === 0 ? <>No loyalty cards yet. {canManage ? <>Open a patient and tap <span className="font-medium">Give a loyalty card</span>, or use <Link href="/loyalty/new" className="font-medium text-brand">Issue a card</Link>.</> : null}</> : 'No cards match.'}
            </p>
          ) : (
            <ul className="mt-2 space-y-2">
              {shown.map((c) => (
                <li key={c.id}>
                  <Link href={`/loyalty/${c.id}`} className="card flex flex-wrap items-center gap-x-3 gap-y-1 p-3 hover:border-brand">
                    <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${tierStyle(c.tier_colour).badge}`}>{c.tier_name}</span>
                    <span className="min-w-0 flex-1">
                      <span className="block break-words text-base font-semibold">{c.holder_name}</span>
                      <span className="block text-sm text-slate-600">{c.card_no} · {c.holder_health1_id} · {c.members} on card · {c.points} points</span>
                    </span>
                    <span className={`text-sm ${c.days_left < 0 ? 'font-semibold text-red-700' : c.days_left <= 30 ? 'font-semibold text-amber-700' : 'text-slate-600'}`}>
                      {c.days_left < 0 ? `Ended ${formatDateIST(`${c.ends_on}T12:00:00+05:30`)}` : `Till ${formatDateIST(`${c.ends_on}T12:00:00+05:30`)}`}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
