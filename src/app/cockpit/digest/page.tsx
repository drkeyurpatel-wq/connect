import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { addDays, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Stay = { id: string; full_name: string; health1_id: string; bed_code: string | null; ward_name: string | null; consultant_name: string | null; day_of_stay: number; expected_stay_days: number | null; expected_discharge_on: string | null; long_stay: boolean; centre_name: string };
type Case = { id: string; full_name: string; health1_id: string; consultant_name: string | null; procedure_name: string | null; planned_admission_on: string };
type Complaint = { id: string; admission_id: string; department: string; detail: string | null; created_at: string; person: { full_name: string } | null };
const DEPT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Other' };

function List({ title, count, empty, children }: { title: string; count: number; empty: string; children: React.ReactNode }) {
  return (
    <section className="mt-4 break-inside-avoid rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold">{title} ({count})</h2>
      {count === 0 ? <p className="mt-1 text-sm text-slate-600">{empty}</p> : <ul className="mt-2 space-y-2">{children}</ul>}
    </section>
  );
}

/** The morning list for a unit head: what is late, who is staying too long, open complaints, who goes home today and who comes in today and tomorrow. */
export default async function MorningList() {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('cockpit.view');
  const filters = getFilters();
  const today = todayIST(); const tomorrow = addDays(today, 1);
  const crm = createClient().schema('crm');
  let stays: Stay[] = []; let cases: Case[] = []; let complaints: Complaint[] = []; let late = 0;
  const ready = new Map<string, { readiness_percent: number; items_late: number; items_blocked: number }>();
  if (can) {
    let sq = crm.from('inpatient_live').select('id, full_name, health1_id, bed_code, ward_name, consultant_name, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, centre_name').eq('is_training', false).order('ward_order').order('bed_code').limit(1000);
    let cq = crm.from('admission_case_live').select('id, full_name, health1_id, consultant_name, procedure_name, planned_admission_on').is('closed_at', null).eq('is_training', false).gte('planned_admission_on', today).lte('planned_admission_on', tomorrow).order('planned_admission_on').limit(200);
    let kq = crm.from('complaint').select('id, admission_id, department, detail, created_at, person:person_id(full_name)').eq('status', 'open').is('deleted_at', null).order('created_at').limit(100);
    let tq = crm.from('task').select('id', { count: 'exact', head: true }).eq('status', 'open').is('deleted_at', null).lt('due_at', new Date().toISOString());
    if (filters.centre) { sq = sq.eq('centre_id', filters.centre); cq = cq.eq('centre_id', filters.centre); kq = kq.eq('centre_id', filters.centre); tq = tq.eq('centre_id', filters.centre); }
    const [s, c, k, t] = await Promise.all([sq, cq, kq, tq]);
    stays = (s.data ?? []) as Stay[]; cases = (c.data ?? []) as Case[]; complaints = (k.data ?? []) as unknown as Complaint[]; late = t.count ?? 0;
    if (cases.length > 0) {
      const { data: sums } = await crm.from('checklist_summary').select('admission_case_id, readiness_percent, items_late, items_blocked').in('admission_case_id', cases.map((x) => x.id));
      for (const x of (sums ?? []) as { admission_case_id: string; readiness_percent: number; items_late: number; items_blocked: number }[]) ready.set(x.admission_case_id, x);
    }
  }
  const long = stays.filter((s) => s.long_stay);
  const going = stays.filter((s) => s.expected_discharge_on !== null && s.expected_discharge_on <= today);
  const stay = (s: Stay, extra: string) => (
    <li key={s.id}><Link href={`/inpatients/${s.id}`} className="block rounded-lg border border-slate-200 p-3 hover:border-brand">
      <span className="block break-words text-sm font-semibold">{s.bed_code ?? 'No bed'} · {s.full_name} <span className="font-normal text-slate-600">{s.health1_id}</span></span>
      <span className="block text-sm text-slate-700">{[s.ward_name, s.consultant_name, extra].filter(Boolean).join(' · ')}</span>
    </Link></li>
  );
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/cockpit" className="text-sm font-medium text-brand print:hidden">‹ Cockpit</Link>
      <h1 className="mt-2 text-xl font-semibold">Morning list</h1>
      <p className="text-sm text-slate-700">{formatDateIST(`${today}T12:00:00+05:30`)}. Practice records are left out.</p>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the cockpit.</p> : (
        <>
          <div className="mt-3 print:hidden"><FilterBar fields={['centre']} path="/cockpit/digest" /></div>
          <section className={`mt-4 rounded-xl border bg-white p-4 ${late > 0 ? 'border-red-300' : 'border-slate-200'}`}>
            <h2 className="text-base font-semibold">Late work</h2>
            {late > 0 ? <Link href="/cockpit/late" className="mt-1 block text-sm font-semibold text-red-700 underline">{late} {late === 1 ? 'task is' : 'tasks are'} past the time allowed. Open the list.</Link> : <p className="mt-1 text-sm text-slate-600">Nothing is late.</p>}
          </section>
          <List title="Staying longer than expected" count={long.length} empty="Nobody.">
            {long.map((s) => stay(s, `day ${s.day_of_stay}${s.expected_stay_days ? ` of an expected ${s.expected_stay_days}` : ''}`))}
          </List>
          <List title="Complaints open" count={complaints.length} empty="None.">
            {complaints.map((k) => (
              <li key={k.id}><Link href={`/inpatients/${k.admission_id}#complaints`} className="block rounded-lg border border-red-200 p-3">
                <span className="block break-words text-sm font-semibold">{k.person?.full_name ?? 'Patient'} · {DEPT[k.department] ?? k.department}</span>
                <span className="block break-words text-sm text-slate-700">{k.detail ? `${k.detail} · ` : ''}opened {formatDateTimeIST(k.created_at)}</span>
              </Link></li>
            ))}
          </List>
          <List title="Expected to go home today" count={going.length} empty="Nobody is expected to go home today.">
            {going.map((s) => stay(s, s.expected_discharge_on && s.expected_discharge_on < today ? `was expected ${formatDateIST(`${s.expected_discharge_on}T12:00:00+05:30`)}` : `day ${s.day_of_stay}`))}
          </List>
          <List title="Coming in today and tomorrow" count={cases.length} empty="No admission is booked for today or tomorrow.">
            {cases.map((c) => {
              const r = ready.get(c.id); const bad = r ? r.items_late + r.items_blocked : 0;
              return (
                <li key={c.id}><Link href={`/cases/${c.id}`} className={`block rounded-lg border p-3 ${bad > 0 ? 'border-red-300' : 'border-slate-200'}`}>
                  <span className="block break-words text-sm font-semibold">{c.full_name} <span className="font-normal text-slate-600">{c.health1_id}</span></span>
                  <span className="block text-sm text-slate-700">{[c.planned_admission_on === today ? 'Today' : 'Tomorrow', c.procedure_name, c.consultant_name].filter(Boolean).join(' · ')}</span>
                  <span className={`block text-sm ${bad > 0 ? 'text-red-700' : 'text-slate-700'}`}>{r ? `${r.readiness_percent}% ready${bad > 0 ? ` · ${bad} late or stuck` : ''}` : 'No checklist yet'}</span>
                </Link></li>
              );
            })}
          </List>
        </>
      )}
    </StaffShell>
  );
}
