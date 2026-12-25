import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatRupees } from '@/lib/format';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { HC_STATUS } from '@/lib/healthcheck';
import { StaffShell } from '@/components/staff/StaffShell';
import { HcStepButtons } from './HcForms';

type Row = { id: string; person_id: string; full_name: string; health1_id: string; plan_name: string; price_paise: number; corporate_name: string | null; arrive_at: string; status: string; confirmed_at: string | null };

/** Health checks for one day: who is coming, for which plan, and one-tap steps. */
export default async function HealthChecksPage({ searchParams }: { searchParams: { day?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('appointment.view');
  const manage = permissions.has('appointment.manage');
  const day = readDay(searchParams.day);
  let rows: Row[] = [];
  if (can) {
    let q = createClient().schema('crm').from('health_check_live').select('id, person_id, full_name, health1_id, plan_name, price_paise, corporate_name, arrive_at, status, confirmed_at').eq('booked_for', day).order('arrive_at').limit(200);
    if (role?.centre_id) q = q.eq('centre_id', role.centre_id);
    const { data } = await q; rows = (data ?? []) as Row[];
    if (rows.length) await createClient().schema('crm').rpc('log_read', { p_table: 'health_check', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const live = rows.filter((r) => r.status !== 'cancelled');
  const n = (st: string[]) => live.filter((r) => st.includes(r.status)).length;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Health checks</h1>
        {manage ? <Link href="/health-checks/new" className="ml-auto inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">Book a health check</Link> : null}
      </div>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include health checks.</p> : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <Link href={`/health-checks?day=${addDays(day, -1)}`} className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-3">‹ Day before</Link>
            <span className="font-semibold">{day === todayIST() ? 'Today, ' : ''}{formatDateIST(`${day}T12:00:00+05:30`)}</span>
            <Link href={`/health-checks?day=${addDays(day, 1)}`} className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-3">Next day ›</Link>
            {day !== todayIST() ? <Link href="/health-checks" className="font-medium text-brand">Today</Link> : null}
            {permissions.has('masters.manage') ? <Link href="/settings/health-plans" className="ml-auto font-medium text-brand">Plans and prices</Link> : null}
          </div>
          <div className="mt-3 grid grid-cols-4 gap-2">
            {([['booked', ['booked'], 'booked'], ['here', ['arrived'], 'here now'], ['tests', ['tests_done', 'reviewed'], 'report awaited'], ['done', ['done'], 'done']] as const).map(([k, st, l]) => (
              <div key={k} className="card p-3"><span className="block text-2xl font-semibold">{n([...st])}</span><span className="text-xs text-slate-600">{l}</span></div>
            ))}
          </div>
          {rows.length === 0 ? <p className="mt-4 card p-4 text-sm text-slate-600">No health check booked for this day.</p> : (
            <ul className="mt-4 space-y-2">
              {rows.map((r) => { const st = HC_STATUS[r.status] ?? { label: r.status, tone: '' }; return (
                <li key={r.id} className="card space-y-2 p-4">
                  <div className="flex flex-wrap items-baseline gap-x-2">
                    <span className="text-sm font-semibold">{r.arrive_at.slice(0, 5)}</span>
                    <Link href={`/health-checks/${r.id}`} className="text-base font-semibold text-brand">{r.full_name}</Link>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}>{st.label}</span>
                    {r.status === 'booked' ? <span className="text-xs text-slate-600">{r.confirmed_at ? 'confirmed' : 'not confirmed yet'}</span> : null}
                  </div>
                  <p className="text-sm text-slate-700">{r.plan_name} · {formatRupees(r.price_paise)}{r.corporate_name ? ` · paid by ${r.corporate_name}` : ''}</p>
                  {manage ? <HcStepButtons id={r.id} status={r.status} /> : null}
                </li>
              ); })}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
