import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatTimeIST } from '@/lib/format';
import { DAYCARE_STATUS } from '@/lib/daycare';
import { StaffShell } from '@/components/staff/StaffShell';
import { CancelForm, StepButtons } from '../DaycareForms';

type S = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; chair_name: string; consultant_name: string | null; series_id: string;
  cycle_no: number; cycles_total: number; purpose: string; starts_at: string; ends_at: string; status: string; arrived_at: string | null; started_at: string | null;
  ended_at: string | null; note: string | null; is_late: boolean };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cols = 'id, centre_id, person_id, full_name, health1_id, chair_name, consultant_name, series_id, cycle_no, cycles_total, purpose, starts_at, ends_at, status, arrived_at, started_at, ended_at, note, is_late';

/** One day-care session: its steps, and the whole course it belongs to. */
export default async function DaycareSessionPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id) || !permissions.has('daycare.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('daycare_session_live').select(cols).eq('id', params.id).maybeSingle();
  const s = data as S | null;
  if (!s) notFound();
  const { data: course } = await crm.from('daycare_session_live').select(cols).eq('series_id', s.series_id).order('starts_at');
  const all = (course ?? []) as S[];
  await crm.rpc('log_read', { p_table: 'daycare_session', p_row_id: s.id, p_person_id: s.person_id, p_centre_id: s.centre_id });
  const manage = permissions.has('daycare.manage');
  const st = DAYCARE_STATUS[s.status] ?? { label: s.status, tone: 'bg-slate-100' };
  const later = all.filter((x) => x.starts_at > s.starts_at && x.status === 'booked').length;
  const day = s.starts_at ? new Date(new Date(s.starts_at).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10) : '';
  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/daycare?day=${day}`} className="text-sm font-medium text-brand">‹ Day-care, {formatDateIST(s.starts_at)}</Link>
      <section className="mt-2 card p-4">
        <h1 className="page-title"><Link href={`/people/${s.person_id}`} className="text-brand">{s.full_name}</Link></h1>
        <p className="text-sm text-slate-600">{s.health1_id}</p>
        <p className="mt-2 text-base">{s.purpose}{s.cycles_total > 1 ? ` · session ${s.cycle_no} of ${s.cycles_total}` : ''}</p>
        <p className="text-sm text-slate-700">{formatDateIST(s.starts_at)}, {formatTimeIST(s.starts_at)}–{formatTimeIST(s.ends_at)} · {s.chair_name}{s.consultant_name ? ` · ${s.consultant_name}` : ''}</p>
        <p className="mt-2 flex flex-wrap gap-2"><span className={`rounded-full px-2 py-0.5 text-sm font-medium ${st.tone}`}>{st.label}</span>{s.is_late ? <span className="rounded-full bg-red-100 px-2 py-0.5 text-sm font-medium text-red-800">Late</span> : null}</p>
        <p className="mt-1 text-xs text-slate-600">{[s.arrived_at ? `arrived ${formatTimeIST(s.arrived_at)}` : null, s.started_at ? `in the chair ${formatTimeIST(s.started_at)}` : null, s.ended_at ? `done ${formatTimeIST(s.ended_at)}` : null].filter(Boolean).join(' · ')}</p>
        {s.note ? <p className="mt-1 text-sm text-slate-700">Note: {s.note}</p> : null}
        {manage ? <div className="mt-3"><StepButtons sessionId={s.id} status={s.status} /></div> : null}
      </section>
      {manage && (s.status === 'booked' || s.status === 'arrived') ? <section className="mt-4 card p-4"><h2 className="mb-2 text-base font-semibold">Cancel</h2><CancelForm sessionId={s.id} laterCount={later} /></section> : null}
      {all.length > 1 ? (
        <section className="mt-4 card p-4">
          <h2 className="mb-2 text-base font-semibold">The whole course ({all.length} sessions)</h2>
          <ul className="divide-y divide-slate-100">
            {all.map((x) => (
              <li key={x.id} className="flex flex-wrap items-baseline gap-x-2 py-2 text-sm">
                <Link href={`/daycare/${x.id}`} className={`font-medium ${x.id === s.id ? 'text-slate-900' : 'text-brand'}`}>Session {x.cycle_no}</Link>
                <span>{formatDateTimeIST(x.starts_at)}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${(DAYCARE_STATUS[x.status] ?? { tone: '' }).tone}`}>{(DAYCARE_STATUS[x.status] ?? { label: x.status }).label}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
