import { simpleKind } from '@/lib/simple-mode';
import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { getFilters } from '@/lib/filters';
import { formatDateIST, formatTimeIST } from '@/lib/format';
import { addDays, dayBounds, readDay, STATUS_LABEL, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { FilterBar } from '@/components/shared/FilterBar';

type Row = {
  id: string; full_name: string; health1_id: string; consultant_name: string; speciality_name: string | null; centre_name: string;
  type_name: string; slot_start: string; status: string; is_training: boolean;
};
const tone: Record<string, string> = {
  booked: 'bg-teal-50 text-teal-900', arrived: 'bg-sky-50 text-sky-900', completed: 'bg-slate-100 text-slate-800',
  cancelled: 'bg-slate-100 text-slate-500', no_show: 'bg-amber-50 text-amber-900',
};

/** The appointments of one day, earliest first. */
export default async function AppointmentsPage({ searchParams }: { searchParams: { date?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const canView = permissions.has('appointment.view');
  const day = readDay(searchParams.date);
  const today = todayIST();
  const filters = getFilters();
  let rows: Row[] = [];
  let failed = false;
  if (canView) {
    const crm = createClient().schema('crm');
    const { from, to } = dayBounds(day);
    let query = crm.from('appointment_live')
      .select('id, full_name, health1_id, consultant_name, speciality_name, centre_name, type_name, slot_start, status, is_training')
      .gte('slot_start', from).lt('slot_start', to).order('slot_start').limit(500);
    if (filters.centre) query = query.eq('centre_id', filters.centre);
    if (filters.speciality) query = query.eq('speciality_id', filters.speciality);
    if (filters.consultant) query = query.eq('consultant_id', filters.consultant);
    const { data, error } = await query;
    failed = Boolean(error);
    rows = (data ?? []) as Row[];
    if (rows.length > 0) {
      await crm.rpc('log_read', { p_table: 'appointment', p_row_id: null, p_person_id: null, p_centre_id: role?.centre_id ?? profile.home_centre_id });
    }
  }
  const live = rows.filter((r) => r.status !== 'cancelled').length;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <h1 className="page-title">Appointments</h1>
      {!canView ? (
        <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include appointments.</p>
      ) : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Link href={`/appointments?date=${addDays(day, -1)}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">‹ Day before</Link>
            <form className="flex items-center gap-2">
              <input type="date" name="date" defaultValue={day} aria-label="Date" className="h-11 rounded-lg border border-slate-300 bg-white px-2 text-sm" />
              <button type="submit" className="h-11 rounded-lg border border-slate-300 px-4 text-sm font-medium">Show</button>
            </form>
            <Link href={`/appointments?date=${addDays(day, 1)}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Day after ›</Link>
            {day !== today ? <Link href="/appointments" className="flex h-11 items-center px-2 text-sm font-medium text-brand">Today</Link> : null}
          </div>
          <div className="mt-3"><FilterBar fields={simpleKind(role?.role_code) ? ['consultant'] : ['centre', 'speciality', 'consultant']} path="/appointments" /></div>
          <p className="mt-4 text-sm text-slate-700">
            <span className="font-semibold">{formatDateIST(`${day}T12:00:00+05:30`)}{day === today ? ' (today)' : ''}</span> · {live} {live === 1 ? 'appointment' : 'appointments'}
          </p>
          {failed ? <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">The list could not be loaded. Try again.</p> : null}
          {rows.length === 0 && !failed ? (
            <p className="mt-3 card p-5 text-sm text-slate-600">
              No appointments on this day. To book one, open a lead or a patient and tap Book appointment.
            </p>
          ) : (
            <ul className="mt-3 space-y-2">
              {rows.map((r) => (
                <li key={r.id}>
                  <Link href={`/appointments/${r.id}`} className="flex items-center gap-3 card p-4 hover:border-brand">
                    <span className="w-20 shrink-0 text-base font-semibold">{formatTimeIST(r.slot_start)}</span>
                    <span className="min-w-0 flex-1">
                      <span className={`block break-words text-base font-medium ${r.status === 'cancelled' ? 'text-slate-500 line-through' : ''}`}>
                        {r.full_name} <span className="font-normal text-slate-600">{r.health1_id}</span>
                        {r.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium no-underline">Practice</span> : null}
                      </span>
                      <span className="block text-sm text-slate-600">{r.consultant_name}{r.speciality_name ? ` · ${r.speciality_name}` : ''} · {r.type_name} · {r.centre_name}</span>
                    </span>
                    <span className={`shrink-0 rounded-lg px-2 py-1 text-xs font-semibold ${tone[r.status] ?? ''}`}>{STATUS_LABEL[r.status] ?? r.status}</span>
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
