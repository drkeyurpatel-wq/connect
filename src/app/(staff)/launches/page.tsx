import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { StaffShell } from '@/components/staff/StaffShell';

type L = { id: string; consultant_name: string; speciality_name: string | null; joining_on: string; owner_name: string | null; status: string; steps_total: number; steps_done: number; steps_late: number };

/** Doctor launches: every joining consultant's launch checklist, with how far it has come. */
export default async function LaunchesPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('marketing.view') || permissions.has('cockpit.view') || permissions.has('network.view');
  const start = permissions.has('marketing.manage') || permissions.has('cockpit.view');
  let rows: L[] = [];
  if (can) {
    let q = createClient().schema('crm').from('consultant_launch_live').select('id, consultant_name, speciality_name, joining_on, owner_name, status, steps_total, steps_done, steps_late').order('joining_on', { ascending: false }).limit(100);
    if (role?.centre_id) q = q.eq('centre_id', role.centre_id);
    const { data } = await q; rows = (data ?? []) as L[];
  }
  const active = rows.filter((r) => r.status === 'active'); const closed = rows.filter((r) => r.status !== 'active');
  const card = (r: L) => {
    const pct = r.steps_total ? Math.round((r.steps_done / r.steps_total) * 100) : 0;
    return (
      <li key={r.id}><Link href={`/launches/${r.id}`} className="card block p-4">
        <span className="flex items-start justify-between gap-2">
          <span className="min-w-0"><span className="block text-base font-semibold text-slate-900">{r.consultant_name}</span>
            <span className="block text-xs text-slate-600">{r.speciality_name ?? 'Speciality not set'} · joins {formatDateIST(`${r.joining_on}T12:00:00+05:30`)}</span></span>
          {r.status !== 'active' ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-700">{r.status === 'done' ? 'Done' : 'Stopped'}</span>
            : Number(r.steps_late) > 0 ? <span className="rounded-full bg-red-50 px-2 py-0.5 text-xs font-semibold text-red-700">{r.steps_late} late</span> : null}
        </span>
        <span className="mt-3 block h-2 overflow-hidden rounded-full bg-slate-100"><span className="block h-full rounded-full bg-teal-600" style={{ width: `${pct}%` }} /></span>
        <span className="mt-1 block text-xs text-slate-600">{r.steps_done} of {r.steps_total} steps done{r.owner_name ? ` · run by ${r.owner_name}` : ''}</span>
      </Link></li>
    );
  };
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div><h1 className="page-title">Doctor launches</h1><p className="mt-1 text-sm text-slate-600">A checklist for every joining doctor, and their first 90 days in numbers.</p></div>
        {start ? <Link href="/launches/new" className="inline-flex h-10 items-center rounded-md bg-brand px-4 text-sm font-semibold text-brand-fg">Start a doctor launch</Link> : null}
      </div>
      {!can ? <p className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include doctor launches.</p> : (
        <>
          {active.length === 0 ? <p className="card p-4 text-sm text-slate-600">No launch running. Start one when a new doctor is about to join.</p> : <ul className="stagger grid gap-3 md:grid-cols-2 xl:grid-cols-3">{active.map(card)}</ul>}
          {closed.length ? <><h2 className="mt-8 text-base font-semibold">Finished or stopped</h2><ul className="mt-3 grid gap-3 md:grid-cols-2 xl:grid-cols-3">{closed.map(card)}</ul></> : null}
          {permissions.has('masters.manage') ? <p className="mt-6 text-xs text-slate-500">The steps and their days are kept in <Link href="/settings/launch-steps" className="text-brand">Settings → Doctor launch steps</Link>.</p> : null}
        </>
      )}
    </StaffShell>
  );
}
