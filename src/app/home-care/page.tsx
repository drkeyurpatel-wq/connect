import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { HC_REQ_STATUS, serviceText } from '@/lib/homecare';
import { StaffShell } from '@/components/staff/StaffShell';
import { VisitButtons } from './HomeForms';

type Req = { id: string; full_name: string; services: string[]; address: string; start_on: string; visits_planned: number; visits_done: number; next_visit_on: string | null; status: string; owner_name: string | null };
type Visit = { id: string; request_id: string; visit_no: number; visit_on: string; status: string; person_id: string };

/** Home care: requests to accept, today's visits, and care going on. */
export default async function HomeCarePage() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('followup.view') || permissions.has('discharge.work') || permissions.has('stay.plan');
  const work = permissions.has('followup.work');
  const today = todayIST();
  let reqs: Req[] = []; let visits: Visit[] = [];
  if (can) {
    const crm = createClient().schema('crm');
    let q = crm.from('home_care_live').select('id, full_name, services, address, start_on, visits_planned, visits_done, next_visit_on, status, owner_name').in('status', ['requested', 'active']).order('created_at').limit(200);
    let v = crm.from('home_care_visit').select('id, request_id, visit_no, visit_on, status, person_id').eq('status', 'planned').lte('visit_on', today).is('deleted_at', null).order('visit_on').limit(200);
    if (role?.centre_id) { q = q.eq('centre_id', role.centre_id); v = v.eq('centre_id', role.centre_id); }
    const [a, b] = await Promise.all([q, v]);
    reqs = (a.data ?? []) as Req[]; visits = (b.data ?? []) as Visit[];
    if (reqs.length) await crm.rpc('log_read', { p_table: 'home_care_request', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const byId = new Map(reqs.map((r) => [r.id, r]));
  const waiting = reqs.filter((r) => r.status === 'requested'); const going = reqs.filter((r) => r.status === 'active');
  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Home care</h1>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include home care.</p> : (
        <>
          <p className="mt-1 text-sm text-slate-600">Arrange home care from the patient&apos;s stay page or their patient page.</p>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <div className="card p-3"><span className={`block text-2xl font-semibold ${waiting.length ? 'text-amber-700' : ''}`}>{waiting.length}</span><span className="text-xs text-slate-600">to accept</span></div>
            <div className="card p-3"><span className="block text-2xl font-semibold">{visits.length}</span><span className="text-xs text-slate-600">visits due today or late</span></div>
            <div className="card p-3"><span className="block text-2xl font-semibold">{going.length}</span><span className="text-xs text-slate-600">care going on</span></div>
          </div>
          <section className="mt-4"><h2 className="text-base font-semibold">Visits due today</h2>
            {visits.length === 0 ? <p className="mt-1 card p-4 text-sm text-slate-600">No visit due.</p> : (
              <ul className="mt-2 space-y-2">{visits.map((v) => { const r = byId.get(v.request_id); return (
                <li key={v.id} className="card space-y-2 p-4">
                  <p><Link href={`/home-care/${v.request_id}`} className="text-base font-semibold text-brand">{r?.full_name ?? 'Patient'}</Link> <span className="text-sm text-slate-600">visit {v.visit_no}{r ? ` of ${r.visits_planned}` : ''}{v.visit_on < today ? ` · late, was due ${formatDateIST(`${v.visit_on}T12:00:00+05:30`)}` : ''}</span></p>
                  {r ? <p className="text-sm text-slate-700">{serviceText(r.services)} · {r.address}</p> : null}
                  {work ? <VisitButtons id={v.id} /> : null}
                </li>); })}</ul>
            )}
          </section>
          <section className="mt-4"><h2 className="text-base font-semibold">Waiting to be accepted</h2>
            {waiting.length === 0 ? <p className="mt-1 text-sm text-slate-600">None.</p> : <List rows={waiting} />}
          </section>
          <section className="mt-4"><h2 className="text-base font-semibold">Care going on</h2>
            {going.length === 0 ? <p className="mt-1 text-sm text-slate-600">None.</p> : <List rows={going} />}
          </section>
        </>
      )}
    </StaffShell>
  );
}

function List({ rows }: { rows: Req[] }) {
  return (
    <ul className="mt-2 divide-y divide-slate-100 card">
      {rows.map((r) => { const st = HC_REQ_STATUS[r.status]; return (
        <li key={r.id}><Link href={`/home-care/${r.id}`} className="block min-h-12 px-4 py-3">
          <span className="text-base font-semibold text-brand">{r.full_name}</span> <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}>{st.label}</span>
          <span className="block text-sm text-slate-700">{serviceText(r.services)} · {r.visits_done} of {r.visits_planned} visits{r.next_visit_on ? ` · next ${formatDateIST(`${r.next_visit_on}T12:00:00+05:30`)}` : ` · starts ${formatDateIST(`${r.start_on}T12:00:00+05:30`)}`}{r.owner_name ? ` · ${r.owner_name}` : ''}</span>
        </Link></li>); })}
    </ul>
  );
}
