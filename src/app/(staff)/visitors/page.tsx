import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateTimeIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { Gate } from './Gate';

type Inside = { id: string; admission_id: string; kind: string; name: string; last_in_at: string | null };

/** The visitor gate: scan passes in and out, and see who is inside now. */
export default async function VisitorsPage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('visitor.scan');
  let inside: Inside[] = []; let today = { in: 0, refused: 0 };
  if (can) {
    const crm = createClient().schema('crm');
    let q = crm.from('visitor_pass').select('id, admission_id, kind, name, last_in_at').eq('inside', true).is('stopped_at', null).is('deleted_at', null).order('last_in_at', { ascending: false }).limit(100);
    if (role?.centre_id) q = q.eq('centre_id', role.centre_id);
    const since = new Date(`${todayIST()}T00:00:00+05:30`).toISOString();
    let s = crm.from('visitor_scan').select('result, direction').eq('direction', 'in').gte('created_at', since).limit(2000);
    if (role?.centre_id) s = s.eq('centre_id', role.centre_id);
    const [a, b] = await Promise.all([q, s]);
    inside = (a.data ?? []) as Inside[];
    const scans = (b.data ?? []) as { result: string }[];
    today = { in: scans.filter((x) => x.result === 'ok').length, refused: scans.filter((x) => x.result !== 'ok').length };
  }
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Visitor gate</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the visitor gate.</p> : (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <section className="card p-4"><Gate /></section>
          <section className="card p-4">
            <div className="grid grid-cols-3 gap-2">
              <div><span className="block text-2xl font-semibold">{inside.length}</span><span className="text-xs text-slate-600">inside now</span></div>
              <div><span className="block text-2xl font-semibold">{today.in}</span><span className="text-xs text-slate-600">let in since midnight</span></div>
              <div><span className={`block text-2xl font-semibold ${today.refused ? 'text-amber-700' : ''}`}>{today.refused}</span><span className="text-xs text-slate-600">turned back</span></div>
            </div>
            <h2 className="mt-4 text-base font-semibold">Inside now</h2>
            {inside.length === 0 ? <p className="mt-1 text-sm text-slate-600">Nobody with a pass is inside.</p> : (
              <ul className="mt-2 divide-y divide-slate-100 text-sm">
                {inside.map((p) => <li key={p.id} className="flex min-h-11 flex-wrap items-center gap-x-2 py-1"><Link href={`/inpatients/${p.admission_id}?tab=family#visitors`} className="font-medium text-brand">{p.name}</Link><span className="text-slate-600">{p.kind === 'attendant' ? 'attendant' : 'visitor'}{p.last_in_at ? ` · in since ${formatDateTimeIST(p.last_in_at)}` : ''}</span></li>)}
              </ul>
            )}
            <p className="mt-3 text-xs text-slate-500">Passes are given on the patient&apos;s stay page, under &quot;Attendant and visitor passes&quot;.{permissions.has('masters.manage') ? <> Visiting hours: <Link href="/settings/visiting-hours" className="text-brand">Settings</Link>.</> : null}</p>
          </section>
        </div>
      )}
    </StaffShell>
  );
}
