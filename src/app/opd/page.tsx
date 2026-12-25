import { simpleKind } from '@/lib/simple-mode';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDuration, formatTimeIST } from '@/lib/format';
import { dayBounds, todayIST } from '@/lib/appointments';
import { nextStep, VISIT_STATUS } from '@/lib/opd';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { CheckInButton, StepButton } from './OpdForms';

type Visit = {
  id: string; full_name: string; health1_id: string; consultant_name: string; token_no: number; is_walk_in: boolean; status: string; loyalty_tier: string | null; loyalty_priority: number | null;
  arrived_at: string; waited_seconds: number | null; outcome_name: string | null; billing_done_at: string | null; is_training: boolean; centre_id: string;
};
type Expected = { id: string; full_name: string; health1_id: string; consultant_name: string; slot_start: string; type_name: string; is_training: boolean };

/** Today's OPD: who is expected, who is here, and the one next step for each. */
export default async function OpdPage() {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('opd.view');
  const canManage = permissions.has('opd.manage');
  const filters = getFilters();
  const today = todayIST();
  let visits: Visit[] = [];
  let expected: Expected[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    const { from, to } = dayBounds(today);
    let vq = crm.from('opd_visit_live')
      .select('id, full_name, health1_id, consultant_name, token_no, is_walk_in, status, arrived_at, waited_seconds, outcome_name, billing_done_at, is_training, centre_id, loyalty_tier, loyalty_priority')
      .eq('visit_date', today).neq('status', 'cancelled').order('arrived_at').limit(500);
    let aq = crm.from('appointment_live').select('id, full_name, health1_id, consultant_name, slot_start, type_name, is_training')
      .eq('status', 'booked').gte('slot_start', from).lt('slot_start', to).order('slot_start').limit(500);
    if (filters.centre) { vq = vq.eq('centre_id', filters.centre); aq = aq.eq('centre_id', filters.centre); }
    if (filters.consultant) { vq = vq.eq('consultant_id', filters.consultant); aq = aq.eq('consultant_id', filters.consultant); }
    const [v, a] = await Promise.all([vq, aq]);
    visits = (v.data ?? []) as Visit[];
    expected = (a.data ?? []) as Expected[];
    if (visits.length + expected.length > 0) {
      await crm.rpc('log_read', { p_table: 'opd_visit', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
    }
  }
  // Those waiting with a priority loyalty card come first (higher tier first), then everyone in order of arrival.
  const waitingNow = (v: Visit) => v.status === 'waiting' || v.status === 'vitals_done';
  const here = visits.filter((v) => v.status !== 'left').sort((a, b) => {
    const pa = waitingNow(a) ? a.loyalty_priority ?? 0 : 0; const pb = waitingNow(b) ? b.loyalty_priority ?? 0 : 0;
    return pb - pa;
  });
  const done = visits.filter((v) => v.status === 'left');
  const wallCentre = filters.centre ?? role?.centre_id ?? profile.home_centre_id;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={10} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">OPD today</h1>
        {canView && wallCentre ? <Link href={`/opd/wall?centre=${wallCentre}`} className="ml-auto flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Waiting-room screen</Link> : null}
        {canManage ? <Link href="/opd/walk-in" className="flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Patient without appointment</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include OPD.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={simpleKind(role?.role_code) ? ['consultant'] : ['centre', 'consultant']} path="/opd" /></div>

          <h2 className="mt-5 text-base font-semibold">Here now ({here.length})</h2>
          {here.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">Nobody is in OPD right now.</p> : (
            <ul className="mt-2 space-y-2">
              {here.map((v) => {
                const next = nextStep(v.status, Boolean(v.outcome_name), Boolean(v.billing_done_at));
                const waiting = v.status === 'waiting' || v.status === 'vitals_done';
                return (
                  <li key={v.id} className="flex items-center gap-3 card p-4">
                    <Link href={`/opd/${v.id}`} className="flex min-w-0 flex-1 items-center gap-3">
                      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-lg font-semibold">{v.token_no}</span>
                      <span className="min-w-0">
                        <span className="block break-words text-base font-medium">{v.full_name}{v.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}{v.loyalty_tier ? <span className={`ml-2 rounded px-2 py-0.5 text-xs font-semibold ${v.loyalty_priority ? 'bg-amber-100 text-amber-900' : 'bg-teal-100 text-teal-900'}`}>{v.loyalty_tier}{v.loyalty_priority ? ' · priority' : ''}</span> : null}</span>
                        <span className="block text-sm text-slate-600">{v.consultant_name}{v.is_walk_in ? ' · walk-in' : ''}</span>
                        <span className={`block text-sm ${waiting && (v.waited_seconds ?? 0) > 1800 ? 'font-semibold text-red-800' : 'text-slate-700'}`}>
                          {VISIT_STATUS[v.status]}{waiting && v.waited_seconds !== null ? ` · ${formatDuration(v.waited_seconds)}` : ''}{v.outcome_name ? ` · ${v.outcome_name}` : ''}
                        </span>
                      </span>
                    </Link>
                    {!canManage || !next ? null : next === 'outcome'
                      ? <Link href={`/opd/${v.id}`} className="flex h-12 shrink-0 items-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Outcome</Link>
                      : <StepButton visitId={v.id} step={next.step} label={next.label} />}
                  </li>
                );
              })}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">Expected today, not here yet ({expected.length})</h2>
          {expected.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">No one else is booked for today.</p> : (
            <ul className="mt-2 space-y-2">
              {expected.map((a) => (
                <li key={a.id} className="flex items-center gap-3 card p-4">
                  <span className="w-20 shrink-0 text-base font-semibold">{formatTimeIST(a.slot_start)}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block break-words text-base font-medium">{a.full_name} <span className="font-normal text-slate-600">{a.health1_id}</span>{a.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}</span>
                    <span className="block text-sm text-slate-600">{a.consultant_name} · {a.type_name}</span>
                  </span>
                  {canManage ? <CheckInButton appointmentId={a.id} /> : null}
                </li>
              ))}
            </ul>
          )}

          <h2 className="mt-6 text-base font-semibold">Seen and left ({done.length})</h2>
          {done.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">No visit has finished yet today.</p> : (
            <ul className="mt-2 space-y-2">
              {done.map((v) => (
                <li key={v.id}>
                  <Link href={`/opd/${v.id}`} className="block card p-4 text-sm hover:border-brand">
                    <span className="font-medium">Token {v.token_no} · {v.full_name}</span>
                    <span className="text-slate-600"> · {v.consultant_name} · {v.outcome_name ?? ''}{v.waited_seconds !== null ? ` · waited ${formatDuration(v.waited_seconds)}` : ''}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </StaffShell>
  );
}
