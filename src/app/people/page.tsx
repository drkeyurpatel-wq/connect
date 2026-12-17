import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; health1_id: string; full_name: string; date_of_birth: string | null; gender: string | null;
  city: string | null; mobile_masked: string | null; created_at: string;
};

export default async function PeoplePage({ searchParams }: { searchParams: { q?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('person.view');
  const q = (searchParams.q ?? '').trim().slice(0, 80);
  const filters = getFilters();

  let rows: Row[] = [];
  let failed = false;
  if (canView) {
    const supabase = createClient();
    const { data, error } = await supabase.schema('crm').rpc('person_search', {
      p_query: q || null, p_centre: filters.centre ?? null, p_from: filters.from ?? null, p_to: filters.to ?? null, p_limit: 50,
    });
    failed = Boolean(error);
    rows = (data ?? []) as Row[];
    if (rows.length > 0) {
      await supabase.schema('crm').rpc('log_read', {
        p_table: 'person', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id,
      });
    }
  }

  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex items-center gap-3">
        <h1 className="text-xl font-semibold">Patients</h1>
        {permissions.has('person.edit') ? (
          <Link href="/people/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">
            Add patient
          </Link>
        ) : null}
      </div>

      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          Your role does not include patient records. Ask your supervisor if you need them.
        </p>
      ) : (
        <>
          <form method="get" className="mt-4 flex gap-2">
            <input name="q" defaultValue={q} placeholder="Name, Health1 ID, mobile number or its last 4 digits"
              className="h-12 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-base outline-none focus:border-brand" />
            <button type="submit" className="h-12 shrink-0 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Find</button>
          </form>
          <div className="mt-3"><FilterBar fields={['centre', 'from', 'to']} path="/people" /></div>

          {failed ? (
            <p className="mt-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
              The list could not be loaded. Refresh the page. If it keeps happening, tell your supervisor.
            </p>
          ) : rows.length === 0 ? (
            <p className="mt-5 rounded-xl border border-slate-200 bg-white p-6 text-base text-slate-700">
              {q ? 'No patient matches that. Check the spelling, or try the mobile number.' : 'No patients for these filters.'}
            </p>
          ) : (
            <>
              <p className="mt-4 text-sm text-slate-600">
                {rows.length === 50 ? 'Showing the first 50. Type a name or number to narrow it down.' : `${rows.length} ${rows.length === 1 ? 'patient' : 'patients'}`}
              </p>
              <ul className="mt-2 space-y-2">
                {rows.map((p) => (
                  <li key={p.id}>
                    <Link href={`/people/${p.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 hover:border-brand">
                      <div className="flex flex-wrap items-baseline gap-x-3">
                        <span className="break-words text-base font-medium">{p.full_name}</span>
                        <span className="text-sm text-slate-600">{p.health1_id}</span>
                      </div>
                      <div className="mt-1 text-sm text-slate-600">
                        {[p.mobile_masked ?? 'No mobile', p.city, `First contact ${formatDateIST(p.created_at)}`].filter(Boolean).join(' · ')}
                      </div>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </StaffShell>
  );
}
