import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { tierBlurb } from '@/lib/loyalty';
import { StaffShell } from '@/components/staff/StaffShell';
import { IssueForm } from '../LoyaltyForms';

type Holder = { id: string; full_name: string; health1_id: string; household_id: string | null };
type Found = { id: string; health1_id: string; full_name: string; mobile_masked: string | null; city: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Issue a loyalty card: find the patient, then pick the tier. */
export default async function NewLoyaltyCardPage({ searchParams }: { searchParams: { person?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canManage = permissions.has('loyalty.manage');
  const crm = createClient().schema('crm');
  const personId = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const q = (searchParams.q ?? '').trim().slice(0, 80);

  let person = null as Holder | null;
  let household = 1;
  let existing: { card_id: string } | null = null;
  let found: Found[] = [];
  let tiers: { id: string; name: string; yearly_fee_paise: number; max_members: number; blurb: string }[] = [];
  if (canManage && personId) {
    const { data } = await crm.from('person').select('id, full_name, health1_id, household_id').eq('id', personId).is('deleted_at', null).maybeSingle();
    person = (data as Holder | null) ?? null;
    if (person) {
      const [h, e, t] = await Promise.all([
        person.household_id ? crm.from('person').select('id', { count: 'exact', head: true }).eq('household_id', person.household_id).is('deleted_at', null) : Promise.resolve({ count: 1 }),
        crm.rpc('loyalty_for_person', { p_person: person.id }),
        crm.from('loyalty_tier').select('id, name, yearly_fee_paise, max_members, opd_discount_pct, diagnostics_discount_pct, inpatient_discount_pct, pharmacy_discount_pct, free_consults, free_health_checks, points_per_100_rupees, priority_opd')
          .eq('active', true).is('deleted_at', null).order('rank'),
      ]);
      household = (h as { count: number | null }).count ?? 1;
      existing = (e.data as { card_id: string } | null) ?? null;
      tiers = ((t.data ?? []) as (Parameters<typeof tierBlurb>[0] & { id: string; name: string; yearly_fee_paise: number })[])
        .map((x) => ({ id: x.id, name: x.name, yearly_fee_paise: x.yearly_fee_paise, max_members: x.max_members, blurb: tierBlurb(x) }));
    }
  } else if (canManage && q.length >= 2) {
    const { data } = await crm.rpc('person_search', { p_query: q, p_centre: null, p_from: null, p_to: null, p_limit: 20 });
    found = (data ?? []) as Found[];
    if (found.length > 0) await crm.rpc('log_read', { p_table: 'person', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/loyalty" className="text-sm font-medium text-brand">‹ Loyalty cards</Link>
      <h1 className="mt-2 page-title">Issue a loyalty card</h1>
      {!canManage ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot issue loyalty cards.</p>
      ) : person ? (
        existing ? (
          <p className="mt-4 card p-4 text-base">
            {person.full_name}&apos;s family already has a card. <Link href={`/loyalty/${existing.card_id}`} className="font-semibold text-brand">Open the card</Link> to renew it, change the tier or add them.
          </p>
        ) : (
          <section className="mt-4 card max-w-xl p-4">
            <p className="mb-4 text-base">For <Link href={`/people/${person.id}`} className="font-semibold text-brand">{person.full_name}</Link> · {person.health1_id}. They will be the card holder.</p>
            {tiers.length === 0 ? <p className="text-sm text-slate-600">No tiers are set up. Ask an admin to add them in Settings → Loyalty card tiers.</p>
              : <IssueForm personId={person.id} tiers={tiers} household={household} />}
          </section>
        )
      ) : (
        <section className="mt-4 card max-w-xl p-4">
          <form className="flex gap-2">
            <input name="q" defaultValue={q} autoFocus placeholder="Name, Health1 ID or mobile number" className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base" />
            <button type="submit" className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
          </form>
          {q.length >= 2 ? (
            found.length === 0 ? <p className="mt-3 text-sm text-slate-600">Nobody found. <Link href="/people/new" className="font-medium text-brand">Register the patient</Link> first.</p> : (
              <ul className="mt-3 divide-y divide-slate-100">
                {found.map((p) => (
                  <li key={p.id}>
                    <Link href={`/loyalty/new?person=${p.id}`} className="flex min-h-12 flex-wrap items-center gap-x-2 py-2">
                      <span className="text-base font-semibold text-brand">{p.full_name}</span>
                      <span className="text-sm text-slate-600">{p.health1_id}{p.mobile_masked ? ` · ${p.mobile_masked}` : ''}{p.city ? ` · ${p.city}` : ''}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            )
          ) : <p className="mt-3 text-sm text-slate-600">Find the patient who will hold the card. Their family on the same record can join it.</p>}
        </section>
      )}
    </StaffShell>
  );
}
