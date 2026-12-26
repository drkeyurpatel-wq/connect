import { notFound } from 'next/navigation';
import { AlsoOpen } from '@/components/hq/AlsoOpen';
import { Fold } from '@/components/hq/Fold';
import { Pager } from '@/components/hq/List';
import { RoomBack, RoomHead, Stat } from '@/components/hq/Room';
import { Table } from '@/components/hq/Table';
import { Chip, field, Meter, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { patientAside } from '@/lib/aside';
import { clock, dayMonth } from '@/lib/due';
import { formatRupees, formatRupeesShort } from '@/lib/format';
import { place } from '@/lib/line';
import { loyaltyArea, TIER_GIVES, tierStyle, type LoyaltySummary } from '@/lib/loyalty';
import { addressOf, pageOf, rowsOf } from '@/lib/paged';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { BillForm, CardLinkForm, ChangeForm, type Tier } from '../LoyaltyForms';

type Card = { id: string; card_no: string; status: string; ends_on: string; days_left: number; centre_id: string; centre_name: string; holder_person_id: string; holder_name: string; holder_health1_id: string; household_id: string | null; tier_id: string; tier_name: string; tier_colour: string; bought_tier_name: string; max_members: number; members: number; points: number; saved_paise: number };
type Use = { id: string; kind: string; area: string | null; bill_ref: string | null; amount_paise: number; discount_paise: number; free_used: string | null; points_redeemed: number; points_value_paise: number; payable_paise: number; points_earned: number; note: string | null; created_at: string; person: { full_name: string } | null };
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i; const USES = 25; const num = (n: number) => <span data-keep-words>{Number(n).toLocaleString('en-IN')}</span>; const money = (p: number) => <span data-keep-words>{formatRupees(Number(p))}</span>;

/** One loyalty card: what the family has left this year, the bill at the desk, every use, who is on it, and the changes to it. */
export default async function LoyaltyCardPage({ params, searchParams }: { params: { id: string }; searchParams: { new?: string; page?: string } }) {
  const { permissions } = await requireStaff(); if (!ID.test(params.id) || !permissions.has('loyalty.view')) notFound(); const crm = createClient().schema('crm');
  const { data: row } = await crm.from('loyalty_card_live').select('id, card_no, status, ends_on, days_left, centre_id, centre_name, holder_person_id, holder_name, holder_health1_id, household_id, tier_id, tier_name, tier_colour, bought_tier_name, max_members, members, points, saved_paise').eq('id', params.id).maybeSingle();
  if (!row) notFound(); const card = row as Card; const page = pageOf(searchParams.page); const manage = permissions.has('loyalty.manage'); const adjust = manage && permissions.has('financial.view');
  const [sum, mem, led, kinds, fam, link, aside] = await Promise.all([
    crm.rpc('loyalty_summary', { p_card: card.id }),
    crm.from('loyalty_member').select('person_id, added_at, person:person_id(full_name, health1_id)').eq('card_id', card.id).is('removed_at', null).is('deleted_at', null).order('added_at'),
    crm.from('loyalty_ledger').select('id, kind, area, bill_ref, amount_paise, discount_paise, free_used, points_redeemed, points_value_paise, payable_paise, points_earned, note, created_at, person:person_id(full_name)', { count: 'exact' }).eq('card_id', card.id).is('deleted_at', null).order('created_at', { ascending: false }).order('id').range(...rowsOf(page, USES)),
    crm.from('loyalty_tier').select('id, name, rank, yearly_fee_paise, max_members, opd_discount_pct, diagnostics_discount_pct, inpatient_discount_pct, pharmacy_discount_pct, free_consults, free_health_checks, points_per_100_rupees, priority_opd').eq('active', true).is('deleted_at', null).order('rank'),
    card.household_id ? crm.from('person').select('id, full_name, health1_id').eq('household_id', card.household_id).is('deleted_at', null).is('merged_into_id', null) : Promise.resolve({ data: [] }),
    crm.from('loyalty_link').select('id').eq('card_id', card.id).is('revoked_at', null).limit(1), patientAside(card.holder_person_id, card.centre_id),
    crm.rpc('log_read', { p_table: 'loyalty_card', p_row_id: card.id, p_person_id: card.holder_person_id, p_centre_id: card.centre_id })]);
  const s = sum.data as LoyaltySummary | null; const members = (mem.data ?? []) as unknown as { person_id: string; person: { full_name: string; health1_id: string } | null }[]; const tiers = (kinds.data ?? []) as Tier[]; const mine = tiers.find((t) => t.id === card.tier_id); const on = new Set(members.map((m) => m.person_id));
  const join = ((fam.data ?? []) as { id: string; full_name: string; health1_id: string }[]).filter((p) => !on.has(p.id)); const dead = card.status === 'cancelled'; const live = card.status === 'active' && card.days_left >= 0; const renew = !dead && card.days_left <= 60; const pe = aside?.person ?? null; const gives = mine ? TIER_GIVES.map(([label, of]) => [label, of(mine)] as const).filter(([, v]) => v !== null) : [];
  const part = s?.next_tier_spend_paise ? Math.round((s.spend_12m_paise / s.next_tier_spend_paise) * 100) : null;
  return (
    <div>
      <RoomBack href="/loyalty" label="Loyalty cards" />
      <RoomHead who={{ id: card.holder_person_id, name: card.holder_name, h1: card.holder_health1_id, age: pe?.age ?? null, sex: pe?.sex ?? null, language: pe?.lang ?? null, mobile: pe?.phones[0] ?? null }} chart={permissions.has('person.view')} here={pe?.here}
        what={<span className="inline-flex flex-wrap items-center gap-2"><span className={`rounded px-1.5 py-px text-grid ${tierStyle(card.tier_colour).badge}`} data-keep-words>{card.tier_name}</span><span className="tabular-nums" data-keep-words>{card.card_no}</span></span>} under={[place(card.centre_name), pe?.city]}
        chips={<>{dead ? <Chip tone="bad">Cancelled</Chip> : !live ? <Chip tone="bad">Ended: renew it to use it again</Chip> : card.days_left <= 60 ? <Chip tone="warn"><span>Ends in</span> <span data-keep-words>{card.days_left}</span> <span>{card.days_left === 1 ? 'day' : 'days'}</span></Chip> : <Chip tone="good">In use</Chip>}{card.bought_tier_name !== card.tier_name ? <Chip><span>Moved from</span> <span data-keep-words>{card.bought_tier_name}</span></Chip> : null}</>}
        stats={<><Stat label={live ? 'Valid until' : 'Ended on'} value={<span data-keep-words>{dayMonth(card.ends_on)}</span>} /><Stat label="Points" value={num(card.points)} sub={s ? money(card.points * s.point_value_paise) : undefined} /><Stat label="Saved so far" value={<span data-keep-words>{formatRupeesShort(Number(card.saved_paise))}</span>} /><Stat label="On the card" value={<span data-keep-words>{card.members} / {card.max_members}</span>} sub="people" /></>} />
      {searchParams.new ? <p role="status" className="mt-3 rounded-md bg-emerald-50 px-3 py-2 text-grid font-medium text-emerald-800">The card is issued. Make the link for the family, so that they have it on their phone.</p> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="min-w-0 space-y-3">
          {manage && live && s ? <Panel><PanelHead title="Bill at the desk" /><BillForm cardId={card.id} points={s.points} freeConsultsLeft={s.free_consults_left} freeChecksLeft={s.free_health_checks_left} members={members.map((m) => ({ id: m.person_id, name: m.person?.full_name ?? 'Member' }))} /></Panel> : null}
          <div><h2 className="text-head font-semibold">Every use of the card</h2>
            <Table rows={(led.data ?? []) as unknown as Use[]} none="The card has not been used yet." cols={[
              { key: 'what', label: 'For', main: true, cell: (l) => <span className="block"><span className="block font-medium">{l.kind === 'bill' ? <span>{loyaltyArea(l.area)}</span> : l.kind === 'fee' ? <span>{l.note ?? 'Fee'}</span> : <><span>Points corrected</span>{l.note ? <span data-keep-words>: {l.note}</span> : null}</>}</span><span className="block text-xs text-slate-600" data-keep-words>{[l.kind === 'bill' ? l.person?.full_name : null, l.bill_ref].filter(Boolean).join(', ')}</span></span> },
              { key: 'when', label: 'When', w: 120, cell: (l) => <span data-keep-words>{dayMonth(l.created_at)}<span className="block text-xs text-slate-500">{clock(l.created_at)}</span></span> },
              { key: 'bill', label: 'Bill', w: 100, right: true, cell: (l) => (l.kind === 'points' || l.kind === 'adjust' ? null : money(l.amount_paise)) },
              { key: 'off', label: 'Taken off', w: 100, right: true, cell: (l) => (l.free_used ? <span>Free visit</span> : l.discount_paise > 0 ? money(l.discount_paise) : null) },
              { key: 'points', label: 'Points', w: 100, right: true, cell: (l) => (l.points_earned || l.points_redeemed ? <span data-keep-words>{[l.points_earned ? `+${l.points_earned}` : '', l.points_redeemed ? `−${l.points_redeemed}` : ''].filter(Boolean).join(', ')}</span> : null) },
              { key: 'paid', label: 'Paid', w: 100, right: true, cell: (l) => (l.kind === 'bill' ? <b className="font-semibold">{money(l.payable_paise)}</b> : l.kind === 'fee' ? <b className="font-semibold">{money(l.amount_paise)}</b> : null) }]} />
            <Pager page={page} size={USES} total={led.count ?? 0} to={(p) => addressOf(`/loyalty/${card.id}`, { page: p })} /></div>
        </div>
        <div className="space-y-3">
          {s ? <Panel><PanelHead title="Left this year" note={<><span>until</span> <span data-keep-words>{dayMonth(s.term_ends_on)}</span></>} />
            <dl className="divide-y divide-line px-3 text-grid">
              {s.free_consults > 0 ? <div className="flex justify-between gap-3 py-1.5"><dt className="text-slate-600">Free consults</dt><dd className="font-semibold tabular-nums" data-keep-words>{s.free_consults_left} / {s.free_consults}</dd></div> : null}
              {s.free_health_checks > 0 ? <div className="flex justify-between gap-3 py-1.5"><dt className="text-slate-600">Free health checks</dt><dd className="font-semibold tabular-nums" data-keep-words>{s.free_health_checks_left} / {s.free_health_checks}</dd></div> : null}
              {gives.filter(([label]) => !label.startsWith('Free') && !label.startsWith('People')).map(([label, v]) => <div key={label} className="flex justify-between gap-3 py-1.5"><dt className="text-slate-600">{label}</dt><dd className="font-medium tabular-nums">{v === 'Yes' ? <span>Yes</span> : <span data-keep-words>{v}</span>}</dd></div>)}
              {s.next_tier && part !== null ? <div className="py-2"><dt className="flex justify-between gap-3 text-slate-600"><span><span>On the way to</span> <b className="font-semibold text-slate-900" data-keep-words>{s.next_tier}</b></span><span className="tabular-nums" data-keep-words>{part}%</span></dt><dd className="mt-1"><Meter v={part} /><span className="mt-1 block text-xs text-slate-600"><span data-keep-words>{formatRupees(s.spend_12m_paise)}</span> <span>spent in 12 months</span>{s.next_tier_gap_paise ? <>, <span data-keep-words>{formatRupees(s.next_tier_gap_paise)}</span> <span>to go</span></> : null}</span></dd></div> : null}
            </dl></Panel> : null}
          <Panel><PanelHead title="On the card" note={<span data-keep-words>{card.members} / {card.max_members}</span>} />
            <ul className="divide-y divide-line text-grid">{members.map((m) => (
              <li key={m.person_id} className="px-3 py-1.5"><span className="flex items-center gap-2"><Link href={`/people/${m.person_id}`} className="min-w-0 flex-1 truncate font-medium hover:underline" ><span data-keep-words>{m.person?.full_name ?? 'Member'}</span></Link>{m.person_id === card.holder_person_id ? <Chip>Holder</Chip> : <span className="text-xs text-slate-500" data-keep-words>{m.person?.health1_id}</span>}</span>
                {manage && m.person_id !== card.holder_person_id && !dead ? <Fold label="Take off the card" small><ChangeForm cardId={card.id} step="remove" label="Take off the card" quiet><input type="hidden" hidden name="person_id" value={m.person_id} /></ChangeForm></Fold> : null}</li>))}</ul>
            {manage && !dead ? <div className="border-t border-line p-3">{join.length > 0 && card.members < card.max_members ? <ChangeForm cardId={card.id} step="add" label="Put on the card" quiet><label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Family on the same record</span><select name="person_id" className={field}>{join.map((p) => <option key={p.id} value={p.id}>{p.full_name}, {p.health1_id}</option>)}</select></label></ChangeForm>
              : <p className="text-xs text-slate-600">{card.members >= card.max_members ? 'The card is full.' : 'Everybody on this record is on the card. Family joins the record by sharing the mobile number.'}</p>}</div> : null}</Panel>
          {manage && !dead ? <Panel><PanelHead title="Change the card" />
            <div className="divide-y divide-line">
              <Fold label="Link for the family's phone" open={Boolean(searchParams.new)}><CardLinkForm cardId={card.id} hasLink={(link.data ?? []).length > 0} phone={aside?.person.phones[0] ?? null} language={aside?.person.lang ?? null} /></Fold>
              {renew ? <Fold label="Renew for a year" open={card.days_left <= 30}><ChangeForm cardId={card.id} step="renew" tiers={tiers} start={tiers.find((t) => t.name === card.bought_tier_name)?.id} label="Renew" /></Fold> : null}
              {live ? <Fold label="Move to another card"><ChangeForm cardId={card.id} step="tier" tiers={tiers.filter((t) => t.id !== card.tier_id)} start={tiers[tiers.findIndex((t) => t.id === card.tier_id) + 1]?.id} label="Change the card" /></Fold> : null}
              {adjust ? <Fold label="Correct the points"><ChangeForm cardId={card.id} step="points" label="Save the correction" quiet /></Fold> : null}
              <Fold label="Cancel the card"><ChangeForm cardId={card.id} step="cancel" label="Cancel the card" quiet /></Fold>
            </div>{renew ? null : <p className="border-t border-line px-3 py-2 text-xs text-slate-600"><span>It can be renewed from 60 days before it ends.</span></p>}</Panel> : null}
          {aside && aside.open.length > 0 ? <Panel><PanelHead title="Open for the holder" /><div className="px-2 pb-2"><AlsoOpen rows={aside.open} person={card.holder_person_id} /></div></Panel> : null}
        </div>
      </div>
    </div>
  );
}
