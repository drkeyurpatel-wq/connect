import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatRupees } from '@/lib/format';
import { loyaltyArea, tierBlurb, tierStyle, type LoyaltySummary } from '@/lib/loyalty';
import { Pager } from '@/components/hq/List';
import { addressOf, pageOf, rowsOf } from '@/lib/paged';
import { StaffShell } from '@/components/staff/StaffShell';
import { BillForm, CardLinkForm, ChangeForm } from '../LoyaltyForms';

type Card = {
  id: string; card_no: string; status: string; starts_on: string; ends_on: string; days_left: number; centre_id: string; centre_name: string;
  holder_person_id: string; holder_name: string; holder_health1_id: string; household_id: string | null; tier_id: string; tier_name: string; tier_colour: string;
  bought_tier_name: string; max_members: number; members: number; points: number; saved_paise: number;
};
type Ledger = {
  id: string; kind: string; area: string | null; bill_ref: string | null; amount_paise: number; discount_paise: number; free_used: string | null;
  points_redeemed: number; points_value_paise: number; payable_paise: number; points_earned: number; note: string | null; created_at: string;
  person: { full_name: string } | null;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const day = (d: string) => formatDateIST(`${d}T12:00:00+05:30`);

/** One loyalty card: the card face, what is left this year, bills at the desk, family on the card, renew, change and cancel. */
export default async function LoyaltyCardPage({ params, searchParams }: { params: { id: string }; searchParams: { new?: string; page?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('loyalty.view')) notFound();
  const crm = createClient().schema('crm');
  const { data: cardRow } = await crm.from('loyalty_card_live').select('*').eq('id', params.id).maybeSingle();
  if (!cardRow) notFound();
  const card = cardRow as Card;
  const page = pageOf(searchParams.page); const USES = 25;
  const canManage = permissions.has('loyalty.manage');
  const canAdjust = canManage && permissions.has('financial.view');
  const [sum, mem, led, tiersRes, fam, link] = await Promise.all([
    crm.rpc('loyalty_summary', { p_card: card.id }),
    crm.from('loyalty_member').select('person_id, added_at, person:person_id(full_name, health1_id)').eq('card_id', card.id).is('removed_at', null).is('deleted_at', null).order('added_at'),
    crm.from('loyalty_ledger').select('id, kind, area, bill_ref, amount_paise, discount_paise, free_used, points_redeemed, points_value_paise, payable_paise, points_earned, note, created_at, person:person_id(full_name)', { count: 'exact' })
      .eq('card_id', card.id).is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(...rowsOf(page, USES)),
    crm.from('loyalty_tier').select('id, name, rank, yearly_fee_paise, max_members, opd_discount_pct, diagnostics_discount_pct, inpatient_discount_pct, pharmacy_discount_pct, free_consults, free_health_checks, points_per_100_rupees, priority_opd')
      .eq('active', true).is('deleted_at', null).order('rank'),
    card.household_id ? crm.from('person').select('id, full_name, health1_id').eq('household_id', card.household_id).is('deleted_at', null).is('merged_into_id', null) : Promise.resolve({ data: [] }),
    crm.from('loyalty_link').select('id').eq('card_id', card.id).is('revoked_at', null).limit(1),
    crm.rpc('log_read', { p_table: 'loyalty_card', p_row_id: card.id, p_person_id: card.holder_person_id, p_centre_id: card.centre_id }),
  ]);
  const s = sum.data as LoyaltySummary | null;
  const members = ((mem.data ?? []) as unknown as { person_id: string; added_at: string; person: { full_name: string; health1_id: string } | null }[]);
  const ledger = (led.data ?? []) as unknown as Ledger[];
  const tierRows = (tiersRes.data ?? []) as (Parameters<typeof tierBlurb>[0] & { id: string; name: string; rank: number; yearly_fee_paise: number })[];
  const tiers = tierRows.map((t) => ({ id: t.id, name: t.name, yearly_fee_paise: t.yearly_fee_paise, max_members: t.max_members, blurb: tierBlurb(t) }));
  const onCard = new Set(members.map((m) => m.person_id));
  const canJoin = ((fam.data ?? []) as { id: string; full_name: string; health1_id: string }[]).filter((p) => !onCard.has(p.id));
  const inUse = card.status === 'active' && card.days_left >= 0;
  const canRenew = card.status !== 'cancelled' && card.days_left <= 60;
  const style = tierStyle(card.tier_colour);
  const thisTier = tierRows.find((t) => t.id === card.tier_id);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/loyalty" className="text-sm font-medium text-brand">‹ Loyalty cards</Link>
      <h1 className="page-title mt-1">Loyalty card</h1>
      {searchParams.new ? <p role="status" className="mt-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Card issued. Make the patient&apos;s card link below so the family has it on their phone.</p> : null}
      <div className="mt-2 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          <section className={`rounded-2xl p-5 shadow-sm ${style.card}`}>
            <div className="flex items-start justify-between gap-3">
              <span>
                <span className="block text-sm opacity-80">Health1 loyalty card</span>
                <span className="block text-2xl font-semibold">{card.tier_name}</span>
              </span>
              <span className="text-right text-sm opacity-90">{card.card_no}<br />{card.centre_name}</span>
            </div>
            <p className="mt-6 text-xl font-semibold">{card.holder_name}</p>
            <p className="text-sm opacity-90">
              {card.status === 'cancelled' ? 'Cancelled' : inUse ? `Valid till ${day(card.ends_on)}` : `Ended ${day(card.ends_on)}`} · {card.members} of {card.max_members} people · {card.points} points
            </p>
          </section>
          {!inUse && card.status !== 'cancelled' ? <p className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">This card has ended. Renew it to use its benefits again; points stay on the card.</p> : null}
          {card.bought_tier_name !== card.tier_name ? <p className="text-sm text-slate-700">Bought as {card.bought_tier_name}; moved up to {card.tier_name} by the family&apos;s spend.</p> : null}

          {s ? (
            <section className="card p-4">
              <h2 className="mb-2 text-base font-semibold">This year ({day(s.term_starts_on)} to {day(s.term_ends_on)})</h2>
              <ul className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                <li><span className="block text-2xl font-semibold">{s.free_consults_left}</span>of {s.free_consults} free consults left</li>
                <li><span className="block text-2xl font-semibold">{s.free_health_checks_left}</span>of {s.free_health_checks} free health checks left</li>
                <li><span className="block text-2xl font-semibold">{s.points}</span>points ({formatRupees(s.points * s.point_value_paise)})</li>
                <li><span className="block text-2xl font-semibold">{formatRupees(card.saved_paise)}</span>saved so far</li>
              </ul>
              <p className="mt-3 text-sm text-slate-700">{thisTier ? tierBlurb(thisTier) : ''}</p>
              {s.next_tier ? (
                <p className="mt-2 text-sm text-slate-700">
                  Spend in the last 12 months {formatRupees(s.spend_12m_paise)}. {s.next_tier_gap_paise ? `${formatRupees(s.next_tier_gap_paise)} more moves the card up to ${s.next_tier}.` : ''}
                </p>
              ) : null}
            </section>
          ) : null}

          {canManage && inUse && s ? (
            <section className="card p-4">
              <h2 className="mb-3 text-base font-semibold">Bill at the desk</h2>
              <BillForm cardId={card.id} points={s.points} freeConsultsLeft={s.free_consults_left} freeChecksLeft={s.free_health_checks_left}
                members={members.map((m) => ({ id: m.person_id, name: m.person?.full_name ?? 'Member' }))} />
            </section>
          ) : null}

          <section className="card p-4">
            <h2 className="mb-2 text-base font-semibold">Use of the card</h2>
            {ledger.length === 0 ? <p className="text-sm text-slate-600">Nothing yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {ledger.map((l) => (
                  <li key={l.id} className="py-2 text-sm">
                    {l.kind === 'bill' ? (
                      <>
                        <span className="block font-medium">{loyaltyArea(l.area)} · {l.person?.full_name ?? ''}{l.bill_ref ? ` · bill ${l.bill_ref}` : ''}</span>
                        <span className="block text-slate-700">
                          {formatRupees(l.amount_paise)}{l.free_used ? ' · free visit used' : l.discount_paise ? ` · ${formatRupees(l.discount_paise)} off` : ''}
                          {l.points_redeemed ? ` · ${l.points_redeemed} points spent` : ''} · paid {formatRupees(l.payable_paise)} · +{l.points_earned} points
                        </span>
                      </>
                    ) : l.kind === 'fee' ? (
                      <span className="block font-medium">{l.note ?? 'Fee'} · {formatRupees(l.amount_paise)}{l.bill_ref ? ` · receipt ${l.bill_ref}` : ''}</span>
                    ) : (
                      <span className="block font-medium">Points corrected: {l.points_earned ? `+${l.points_earned}` : `−${l.points_redeemed}`} · {l.note}</span>
                    )}
                    <span className="block text-slate-500">{formatDateTimeIST(l.created_at)}</span>
                  </li>
                ))}
              </ul>
            )}
            <Pager page={page} size={USES} total={led.count ?? 0} to={(p) => addressOf(`/loyalty/${card.id}`, { page: p })} />
          </section>
        </div>

        <div className="space-y-4">
          <section className="card p-4">
            <h2 className="mb-2 text-base font-semibold">On the card</h2>
            <ul className="space-y-2">
              {members.map((m) => (
                <li key={m.person_id} className="text-sm">
                  <Link href={`/people/${m.person_id}`} className="font-medium text-brand">{m.person?.full_name ?? 'Member'}</Link>
                  <span className="text-slate-600"> {m.person?.health1_id}{m.person_id === card.holder_person_id ? ' · holder' : ''}</span>
                  {canManage && m.person_id !== card.holder_person_id && card.status !== 'cancelled' ? (
                    <details className="mt-1"><summary className="cursor-pointer text-sm text-slate-600">Take off the card</summary>
                      <div className="mt-2"><ChangeForm cardId={card.id} step="remove" label="Take off the card" tone="danger"><input type="hidden" hidden name="person_id" value={m.person_id} /></ChangeForm></div>
                    </details>
                  ) : null}
                </li>
              ))}
            </ul>
            {canManage && card.status !== 'cancelled' ? (
              canJoin.length > 0 && card.members < card.max_members ? (
                <div className="mt-3">
                  <ChangeForm cardId={card.id} step="add" label="Add to the card" tone="quiet">
                    <label className="block text-sm font-medium">Family member
                      <select name="person_id" className="mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base">
                        {canJoin.map((p) => <option key={p.id} value={p.id}>{p.full_name} · {p.health1_id}</option>)}
                      </select>
                    </label>
                  </ChangeForm>
                </div>
              ) : <p className="mt-3 text-sm text-slate-600">{card.members >= card.max_members ? `${card.tier_name} allows ${card.max_members} people.` : 'Family on the same record can be added here. Family join the record by sharing a mobile number.'}</p>
            ) : null}
          </section>

          {canManage && card.status !== 'cancelled' ? (
            <section className="card p-4">
              <h2 className="mb-2 text-base font-semibold">The family&apos;s phone</h2>
              <CardLinkForm cardId={card.id} hasLink={((link.data ?? []) as unknown[]).length > 0} />
            </section>
          ) : null}

          {canManage && card.status !== 'cancelled' ? (
            <section className="card space-y-3 p-4">
              <h2 className="text-base font-semibold">Change the card</h2>
              {canRenew ? (
                <details open={card.days_left <= 30}><summary className="cursor-pointer text-base font-medium">Renew for a year</summary>
                  <div className="mt-2"><ChangeForm cardId={card.id} step="renew" tiers={tiers} defaultTierId={tierRows.find((t) => t.name === card.bought_tier_name)?.id} label="Renew" /></div>
                </details>
              ) : <p className="text-sm text-slate-600">Renewal opens 60 days before the card ends ({day(card.ends_on)}).</p>}
              {inUse ? (
                <details><summary className="cursor-pointer text-base font-medium">Move to another tier</summary>
                  <div className="mt-2"><ChangeForm cardId={card.id} step="tier" tiers={tiers.filter((t) => t.id !== card.tier_id)} label="Change the tier" /></div>
                </details>
              ) : null}
              {canAdjust ? (
                <details><summary className="cursor-pointer text-base font-medium">Correct points</summary>
                  <div className="mt-2"><ChangeForm cardId={card.id} step="points" label="Save the correction" tone="quiet" /></div>
                </details>
              ) : null}
              <details><summary className="cursor-pointer text-base font-medium text-red-700">Cancel the card</summary>
                <div className="mt-2"><ChangeForm cardId={card.id} step="cancel" label="Cancel the card" tone="danger" /></div>
              </details>
            </section>
          ) : null}
        </div>
      </div>
    </StaffShell>
  );
}
