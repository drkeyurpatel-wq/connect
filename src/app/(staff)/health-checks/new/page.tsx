import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatRupees } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { BookHcForm } from '../HcForms';

type P = { id: string; full_name: string; health1_id: string; centre_id: string; gender: string | null };
type Found = { id: string; health1_id: string; full_name: string; mobile_masked: string | null; city: string | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Book a health check: find the person, then pick the plan, day and time. */
export default async function NewHealthCheckPage({ searchParams }: { searchParams: { person?: string; q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('appointment.manage');
  const crm = createClient().schema('crm');
  const personId = searchParams.person && uuid.test(searchParams.person) ? searchParams.person : null;
  const q = (searchParams.q ?? '').trim().slice(0, 80);
  let person = null as P | null; let found: Found[] = []; let plans: { id: string; label: string }[] = []; let accounts: { id: string; name: string }[] = [];
  if (can && personId) {
    const { data } = await crm.from('person').select('id, full_name, health1_id, centre_id, gender').eq('id', personId).is('deleted_at', null).maybeSingle();
    person = (data as P | null) ?? null;
    if (person) {
      const [pl, ca] = await Promise.all([
        crm.from('health_plan').select('id, name, price_paise, for_gender, min_age, centre_id').eq('active', true).is('deleted_at', null).order('display_order'),
        permissions.has('network.view') ? crm.from('corporate_account').select('id, name').is('deleted_at', null).order('name').limit(1000) : Promise.resolve({ data: [] }),
      ]);
      const g = person.gender;
      plans = ((pl.data ?? []) as { id: string; name: string; price_paise: number; for_gender: string; min_age: number | null; centre_id: string | null }[])
        .filter((x) => (!x.centre_id || x.centre_id === (role?.centre_id ?? person!.centre_id)) && (x.for_gender === 'any' || !g || x.for_gender === g))
        .map((x) => ({ id: x.id, label: `${x.name} · ${formatRupees(x.price_paise)}${x.min_age ? ` · ${x.min_age}+ years` : ''}` }));
      accounts = ((ca as { data: { id: string; name: string }[] | null }).data ?? []);
    }
  } else if (can && q.length >= 2) {
    const { data } = await crm.rpc('person_search', { p_query: q, p_centre: null, p_from: null, p_to: null, p_limit: 20 });
    found = (data ?? []) as Found[];
    if (found.length) await crm.rpc('log_read', { p_table: 'person', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/health-checks" className="text-sm font-medium text-brand">‹ Health checks</Link>
      <h1 className="mt-2 page-title">Book a health check</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot book health checks.</p> : person ? (
        <section className="mt-4 card max-w-xl p-4">
          <p className="mb-4 text-base">For <Link href={`/people/${person.id}`} className="font-semibold text-brand">{person.full_name}</Link> · {person.health1_id}</p>
          {plans.length === 0 ? <p className="text-sm text-slate-600">No plan is set up. An admin adds them in Settings → Health-check plans.</p> : <BookHcForm personId={person.id} plans={plans} accounts={accounts} today={todayIST()} />}
        </section>
      ) : (
        <section className="mt-4 card max-w-xl p-4">
          <form className="flex gap-2">
            <input name="q" defaultValue={q} autoFocus placeholder="Name, Health1 ID or mobile number" className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base" />
            <button type="submit" className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
          </form>
          {q.length >= 2 ? (found.length === 0 ? <p className="mt-3 text-sm text-slate-600">Nobody found. <Link href="/people/new" className="font-medium text-brand">Register the person</Link> first.</p> : (
            <ul className="mt-3 divide-y divide-slate-100">
              {found.map((p) => <li key={p.id}><Link href={`/health-checks/new?person=${p.id}`} className="flex min-h-12 flex-wrap items-center gap-x-2 py-2"><span className="text-base font-semibold text-brand">{p.full_name}</span><span className="text-sm text-slate-600">{p.health1_id}{p.mobile_masked ? ` · ${p.mobile_masked}` : ''}{p.city ? ` · ${p.city}` : ''}</span></Link></li>)}
            </ul>
          )) : <p className="mt-3 text-sm text-slate-600">Find the person first.</p>}
        </section>
      )}
    </StaffShell>
  );
}
