import Link from 'next/link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatTimeIST } from '@/lib/format';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { OT_STATUS } from '@/lib/ot';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';
import { AutoRefresh } from '@/components/shared/AutoRefresh';

type Row = {
  id: string; theatre_id: string; theatre_name: string; full_name: string; consultant_name: string; anaesthetist: string | null; procedure_text: string;
  slot_start: string; slot_end: string; equipment: string | null; implant_ready: boolean | null; is_emergency: boolean; status: string; bed_code: string | null;
  readiness_percent: number | null; is_late: boolean; late_minutes: number | null; delay_reason_name: string | null; cancel_reason_name: string | null; is_training: boolean;
};

/** The theatre and cath lab board for one day: each case, where it stands and what is not ready. */
export default async function OtPage({ searchParams }: { searchParams: { date?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('ot.view');
  const canManage = permissions.has('ot.manage');
  const filters = getFilters();
  const day = readDay(searchParams.date);
  const today = todayIST();
  let rows: Row[] = [];
  if (canView) {
    const crm = createClient().schema('crm');
    let q = crm.from('ot_board_live')
      .select('id, theatre_id, theatre_name, full_name, consultant_name, anaesthetist, procedure_text, slot_start, slot_end, equipment, implant_ready, is_emergency, status, bed_code, readiness_percent, is_late, late_minutes, delay_reason_name, cancel_reason_name, is_training')
      .eq('slot_date', day).order('theatre_order').order('theatre_name').order('slot_start').limit(500);
    if (filters.centre) q = q.eq('centre_id', filters.centre);
    if (filters.consultant) q = q.eq('consultant_id', filters.consultant);
    const { data } = await q;
    rows = (data ?? []) as Row[];
    if (rows.length > 0) await crm.rpc('log_read', { p_table: 'ot_booking', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
  }
  const theatres = Array.from(new Map(rows.map((r) => [r.theatre_id, r.theatre_name])).entries());
  const live = rows.filter((r) => r.status !== 'cancelled').length;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <AutoRefresh seconds={5} />
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Theatre and cath lab</h1>
        {canManage ? <Link href="/ot/new" className="ml-auto flex h-12 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">Book a case</Link> : null}
      </div>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include the theatre board.</p>
      ) : (
        <>
          <div className="mt-3"><FilterBar fields={['centre', 'consultant']} path="/ot" /></div>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link href={`/ot?date=${addDays(day, -1)}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">‹ Day before</Link>
            <form className="flex items-center gap-2">
              <input type="date" name="date" defaultValue={day} aria-label="Date" className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" />
              <button type="submit" className="h-11 rounded-lg border border-slate-300 px-3 text-sm font-medium">Go</button>
            </form>
            <Link href={`/ot?date=${addDays(day, 1)}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Day after ›</Link>
            {day !== today ? <Link href="/ot" className="flex h-11 items-center px-2 text-sm font-medium text-brand">Today</Link> : null}
          </div>
          <p className="mt-3 text-sm"><span className="font-semibold">{formatDateIST(`${day}T12:00:00+05:30`)}{day === today ? ' (today)' : ''}</span> · {live} {live === 1 ? 'case' : 'cases'}</p>
          {rows.length === 0 ? <p className="mt-3 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">No case is booked on this day.</p>
            : theatres.map(([id, name]) => (
            <section key={id} className="mt-5">
              <h2 className="text-base font-semibold">{name}</h2>
              <ul className="mt-2 space-y-2">
                {rows.filter((r) => r.theatre_id === id).map((r) => {
                  const done = r.status === 'out' || r.status === 'cancelled';
                  const notReady = [r.implant_ready === false && !done ? 'Implant not confirmed' : null, r.readiness_percent !== null && r.readiness_percent < 100 && !done ? `Paperwork ${r.readiness_percent}%` : null].filter(Boolean);
                  return (
                    <li key={r.id}>
                      <Link href={`/ot/${r.id}`} className={`block rounded-xl border p-4 ${r.status === 'cancelled' ? 'border-slate-200 bg-slate-100 text-slate-600' : r.is_late ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-base font-semibold">{formatTimeIST(r.slot_start)} to {formatTimeIST(r.slot_end)}</span>
                          <span className={`text-sm font-medium ${r.is_late ? 'text-red-800' : ''}`}>{OT_STATUS[r.status]}{r.is_late ? ' · late' : ''}</span>
                          {r.is_emergency ? <span className="rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Emergency</span> : null}
                          {r.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
                        </span>
                        <span className="mt-1 block break-words text-base font-medium">{r.procedure_text}</span>
                        <span className="block break-words text-sm text-slate-700">{r.full_name}{r.bed_code ? ` · bed ${r.bed_code}` : ' · not admitted yet'}</span>
                        <span className="block text-sm text-slate-700">{r.consultant_name}{r.anaesthetist ? ` · anaesthetist ${r.anaesthetist}` : ''}{r.equipment ? ` · ${r.equipment}` : ''}</span>
                        {r.cancel_reason_name ? <span className="block text-sm">Cancelled: {r.cancel_reason_name}</span> : null}
                        {r.delay_reason_name ? <span className="block text-sm text-red-800">Started {r.late_minutes} min late: {r.delay_reason_name}</span> : null}
                        {notReady.length ? <span className="mt-1 flex flex-wrap gap-1">{notReady.map((n) => <span key={n} className="rounded bg-amber-100 px-2 py-1 text-xs font-medium text-amber-900">{n}</span>)}</span> : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>
      )}
    </StaffShell>
  );
}
