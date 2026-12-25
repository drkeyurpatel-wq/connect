import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { StaffShell } from '@/components/staff/StaffShell';
import { NewGrievanceForm } from '../GrievanceForms';

type Found = { id: string; health1_id: string; full_name: string; mobile_masked: string | null };
type Person = { id: string; full_name: string; health1_id: string };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Record a grievance: find the patient, or write the name of a family member or visitor who is not registered. */
export default async function NewGrievancePage({ searchParams }: { searchParams: { person?: string; q?: string; anon?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('grievance.manage');
  const crm = createClient().schema('crm');
  const q = (searchParams.q ?? '').trim().slice(0, 80);
  let person = null as Person | null;
  let found: Found[] = [];
  let centres: { id: string; name: string }[] = [];
  if (can && searchParams.person && uuid.test(searchParams.person)) {
    const { data } = await crm.from('person').select('id, full_name, health1_id').eq('id', searchParams.person).is('deleted_at', null).maybeSingle();
    person = (data as Person | null) ?? null;
  } else if (can && q.length >= 2) {
    const { data } = await crm.rpc('person_search', { p_query: q, p_centre: null, p_from: null, p_to: null, p_limit: 20 });
    found = (data ?? []) as Found[];
    if (found.length > 0) await crm.rpc('log_read', { p_table: 'person', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  if (can && (person || searchParams.anon)) {
    const { data } = await crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order');
    centres = (data ?? []) as { id: string; name: string }[];
    const home = role?.centre_id ?? profile.home_centre_id;
    centres.sort((a, b) => Number(b.id === home) - Number(a.id === home));
  }
  const now = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16);
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/grievances" className="text-sm font-medium text-brand">‹ Grievance register</Link>
      <h1 className="mt-2 page-title">Record a grievance</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role cannot record grievances.</p>
        : person || searchParams.anon ? (
          <section className="mt-4 card max-w-2xl p-4"><NewGrievanceForm person={person} centres={centres} nowLocal={now} /></section>
        ) : (
          <section className="mt-4 card max-w-xl p-4">
            <form className="flex gap-2">
              <input name="q" defaultValue={q} autoFocus placeholder="Patient name, Health1 ID or mobile" className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base" />
              <button type="submit" className="h-12 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
            </form>
            {q.length >= 2 ? (found.length === 0 ? <p className="mt-3 text-sm text-slate-600">No patient found.</p> : (
              <ul className="mt-3 divide-y divide-slate-100">
                {found.map((p) => (
                  <li key={p.id}><Link href={`/grievances/new?person=${p.id}`} className="flex min-h-12 flex-wrap items-center gap-x-2 py-2">
                    <span className="text-base font-semibold text-brand">{p.full_name}</span><span className="text-sm text-slate-600">{p.health1_id}{p.mobile_masked ? ` · ${p.mobile_masked}` : ''}</span>
                  </Link></li>
                ))}
              </ul>
            )) : null}
            <Link href="/grievances/new?anon=1" className="mt-4 flex h-12 items-center justify-center rounded-lg border border-slate-300 text-base font-medium">The person is not a registered patient</Link>
          </section>
        )}
    </StaffShell>
  );
}
