import { notFound } from 'next/navigation';
import { FindFirst } from '@/components/hq/FindFirst';
import { SubHead } from '@/components/hq/Table';
import { btn, Panel } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { IssueForm, type Tier } from '../LoyaltyForms';

const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Issues a loyalty card: which patient holds it, then which of the cards, side by side. */
export default async function NewLoyaltyCardPage({ searchParams }: { searchParams: { person?: string } }) {
  const { permissions } = await requireStaff(); if (!permissions.has('loyalty.manage')) notFound(); const crm = createClient().schema('crm'); const id = searchParams.person && ID.test(searchParams.person) ? searchParams.person : null;
  const person = id ? ((await crm.from('person').select('id, full_name, health1_id, household_id').eq('id', id).is('deleted_at', null).maybeSingle()).data as { id: string; full_name: string; health1_id: string; household_id: string | null } | null) : null;
  if (!person) return <div className="max-w-2xl"><SubHead back="Loyalty cards" backTo="/loyalty" title="Issue a card" note="The patient who is chosen here holds the card. The family on the same record can join it." /><div className="mt-3"><FindFirst to="/loyalty/new" add={permissions.has('person.edit') && permissions.has('contact.view') ? '/people/new?next=card' : null} /></div></div>;
  const [home, has, kinds] = await Promise.all([
    person.household_id ? crm.from('person').select('id', { count: 'exact', head: true }).eq('household_id', person.household_id).is('deleted_at', null).is('merged_into_id', null) : Promise.resolve({ count: 1 }), crm.rpc('loyalty_for_person', { p_person: person.id }),
    crm.from('loyalty_tier').select('id, name, yearly_fee_paise, max_members, opd_discount_pct, diagnostics_discount_pct, inpatient_discount_pct, pharmacy_discount_pct, free_consults, free_health_checks, points_per_100_rupees, priority_opd').eq('active', true).is('deleted_at', null).order('rank')]);
  const old = (has.data as { card_id: string } | null) ?? null; const tiers = (kinds.data ?? []) as Tier[];
  return (
    <div className="max-w-5xl">
      <SubHead back="Loyalty cards" backTo="/loyalty" title="Issue a card" note={<><span>for</span> <Link href={`/people/${person.id}`} className="font-semibold text-slate-900 hover:underline"><span data-keep-words>{person.full_name}</span></Link><span data-keep-words>, {person.health1_id}</span></>}><Link href="/loyalty/new" className={btn()}>Another patient</Link></SubHead>
      <div className="mt-3">{old ? <Panel className="p-4 text-head"><p>This family has a card already. It can be renewed, moved to another card or given more people.</p><Link href={`/loyalty/${old.card_id}`} className={`${btn('main', 'md')} mt-3`}>Open the card</Link></Panel>
        : tiers.length === 0 ? <Panel className="p-4 text-head">No card is set up yet. An admin adds them in Settings, under Loyalty card tiers.</Panel> : <IssueForm personId={person.id} tiers={tiers} household={(home as { count: number | null }).count ?? 1} />}</div>
    </div>
  );
}
