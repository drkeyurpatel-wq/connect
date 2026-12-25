import Link from '@/components/shared/Link';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatTimeIST, formatDateIST } from '@/lib/format';
import { addDays, dayBounds, readDay, todayIST } from '@/lib/appointments';
import { CHAIR_KIND, DAYCARE_STATUS } from '@/lib/daycare';
import { StaffShell } from '@/components/staff/StaffShell';
import { StepButtons } from './DaycareForms';

type Chair = { id: string; name: string; kind: string; centre_id: string };
type Row = { id: string; chair_id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string | null; purpose: string;
  cycle_no: number; cycles_total: number; starts_at: string; ends_at: string; status: string; is_late: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The day-care board for one day: each chair with its sessions in time order, and one-tap steps. */
export default async function DaycarePage({ searchParams }: { searchParams: { day?: string; centre?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  const can = permissions.has('daycare.view');
  const manage = permissions.has('daycare.manage');
  const day = readDay(searchParams.day);
  const crm = createClient().schema('crm');
  const centreId = searchParams.centre && uuid.test(searchParams.centre) ? searchParams.centre : role?.centre_id ?? profile.home_centre_id;
  let chairs: Chair[] = []; let rows: Row[] = []; let centres: { id: string; name: string }[] = [];
  if (can) {
    const { from, to } = dayBounds(day);
    const [c, s, cs] = await Promise.all([
      crm.from('daycare_chair').select('id, name, kind, centre_id').eq('active', true).is('deleted_at', null).eq('centre_id', centreId ?? '').order('display_order').order('name'),
      crm.from('daycare_session_live').select('id, chair_id, person_id, full_name, health1_id, consultant_name, purpose, cycle_no, cycles_total, starts_at, ends_at, status, is_late')
        .eq('centre_id', centreId ?? '').gte('starts_at', from).lt('starts_at', to).order('starts_at').limit(300),
      role?.centre_id ? Promise.resolve({ data: [] }) : crm.from('centre').select('id, name').eq('active', true).is('deleted_at', null).order('display_order'),
    ]);
    chairs = (c.data ?? []) as Chair[]; rows = (s.data ?? []) as Row[]; centres = (cs.data ?? []) as { id: string; name: string }[];
    if (rows.length) await crm.rpc('log_read', { p_table: 'daycare_session', p_row_id: null, p_person_id: null, p_centre_id: centreId });
  }
  const live = rows.filter((r) => r.status !== 'cancelled');
  const count = (st: string) => live.filter((r) => r.status === st).length;
  const q = (d: string) => `/daycare?day=${d}${searchParams.centre ? `&centre=${searchParams.centre}` : ''}`;
  return (
    <StaffShell profile={profile} activeRole={role}>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">Day-care</h1>
        {manage && can ? <Link href="/daycare/new" className="ml-auto inline-flex h-11 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-brand-fg">Book a session</Link> : null}
      </div>
      {!can ? <p className="mt-5 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">Your role does not include day-care.</p> : (
        <>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
            <Link href={q(addDays(day, -1))} className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-3">‹ Day before</Link>
            <span className="font-semibold">{day === todayIST() ? 'Today, ' : ''}{formatDateIST(`${day}T12:00:00+05:30`)}</span>
            <Link href={q(addDays(day, 1))} className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-3">Next day ›</Link>
            {day !== todayIST() ? <Link href={q(todayIST())} className="font-medium text-brand">Today</Link> : null}
            {centres.length > 1 ? (
              <form className="ml-auto flex gap-2"><input type="hidden" hidden name="day" value={day} />
                <select name="centre" defaultValue={centreId ?? ''} className="h-11 rounded-lg border border-slate-300 bg-white px-2">{centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                <button className="h-11 rounded-lg border border-slate-300 bg-white px-3">Show</button>
              </form>
            ) : null}
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-5">
            {([['booked', 'booked'], ['arrived', 'waiting'], ['in_chair', 'in the chair'], ['done', 'done'], ['no_show', 'did not come']] as const).map(([k, l]) => (
              <div key={k} className="card p-3"><span className="block text-2xl font-semibold">{count(k)}</span><span className="text-xs text-slate-600">{l}</span></div>
            ))}
          </div>
          {chairs.length === 0 ? (
            <p className="mt-4 card p-4 text-sm text-slate-600">No day-care chairs at this centre yet. {permissions.has('masters.manage') ? <Link href="/settings/daycare-chairs" className="font-medium text-brand">Add them in Settings → Day-care chairs</Link> : 'An admin adds them in Settings → Day-care chairs.'}</p>
          ) : (
            <div className="mt-4 grid gap-3 lg:grid-cols-2">
              {chairs.map((c) => {
                const mine = rows.filter((r) => r.chair_id === c.id);
                return (
                  <section key={c.id} className="card p-4">
                    <h2 className="text-base font-semibold">{c.name} <span className="text-sm font-normal text-slate-600">· {CHAIR_KIND[c.kind] ?? c.kind}</span></h2>
                    {mine.length === 0 ? <p className="mt-1 text-sm text-slate-600">Free all day.</p> : (
                      <ul className="mt-2 divide-y divide-slate-100">
                        {mine.map((r) => {
                          const st = DAYCARE_STATUS[r.status] ?? { label: r.status, tone: 'bg-slate-100' };
                          return (
                            <li key={r.id} className="space-y-2 py-3">
                              <div className="flex flex-wrap items-baseline gap-x-2">
                                <span className="text-sm font-semibold">{formatTimeIST(r.starts_at)}–{formatTimeIST(r.ends_at)}</span>
                                <Link href={`/daycare/${r.id}`} className="text-base font-semibold text-brand">{r.full_name}</Link>
                                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${st.tone}`}>{st.label}</span>
                                {r.is_late ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-xs font-medium text-red-800">Late</span> : null}
                              </div>
                              <p className="text-sm text-slate-700">{r.purpose}{r.cycles_total > 1 ? ` · session ${r.cycle_no} of ${r.cycles_total}` : ''}{r.consultant_name ? ` · ${r.consultant_name}` : ''}</p>
                              {manage ? <StepButtons sessionId={r.id} status={r.status} /> : null}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </>
      )}
    </StaffShell>
  );
}
