import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Group } from '@/components/line/Group';
import { OneTap } from '@/components/line/OneTap';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { todayIST } from '@/lib/appointments';
import { clock, dayMonth, daysFrom, dayWord, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { patientLeft } from './actions';

type Row = {
  id: string; admission_id: string; person_id: string; full_name: string; health1_id: string; payer_group: string; status: string; planned_on: string | null; fit_at: string | null; left_at: string | null; target_minutes: number | null; consultant_name: string; bed_code: string | null; elapsed_seconds: number | null;
  steps_total: number; steps_closed: number; holding_step: string | null; holding_late_seconds: number | null; is_training: boolean;
};
const HOW = ['When the doctor says the patient may go, every desk gets its step at once.', 'The row says which step the patient is waiting for.', 'When every step is done, tap "Patient has left". The bed then goes for cleaning.'];

/** Going home: who is leaving now, what they wait for, and who is planned. */
export default async function DischargePage() {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const today = todayIST(); const crm = createClient().schema('crm'); const canWork = permissions.has('discharge.work');
  let q = crm.from('discharge_live').select('id, admission_id, person_id, full_name, health1_id, payer_group, status, planned_on, fit_at, left_at, target_minutes, consultant_name, bed_code, elapsed_seconds, steps_total, steps_closed, holding_step, holding_late_seconds, is_training')
    .or(`status.neq.left,left_at.gte.${today}T00:00:00+05:30`).order('fit_at', { nullsFirst: false }).limit(1000);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }] = await Promise.all([q, crm.rpc('log_read', { p_table: 'discharge_case', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const rows = (data ?? []) as Row[];
  const now = rows.filter((r) => r.status === 'in_progress'); const planned = rows.filter((r) => r.status === 'planned').sort((a, b) => (a.planned_on ?? '').localeCompare(b.planned_on ?? '')); const left = rows.filter((r) => r.status === 'left');
  const over = (r: Row) => r.target_minutes !== null && (r.elapsed_seconds ?? 0) > r.target_minutes * 60; const stuck = (r: Row) => (r.holding_late_seconds ?? 0) > 0;

  return (
    <div>
      <AutoRefresh seconds={15} />
      <PageHead title="Going home" how={{ id: 'discharge', steps: HOW }} sub={<><span>{now.length} going home now</span>, <span>{planned.length} planned</span></>} />
      {error ? <Failed /> : rows.length === 0 ? <Empty title="Nobody is going home right now">A patient comes here when the doctor plans the day, or says the patient is fit to go.</Empty> : null}
      {now.length > 0 ? (
        <Group title="Going home now" n={now.length} late={now.some((r) => over(r) || stuck(r))}>{now.map((r) => (
          <Slip key={r.id} stub={<Stub ticket={r.bed_code} icon="discharge" tone={over(r) || stuck(r) ? 'late' : undefined} />}
            side={<><span className={`block text-lg font-semibold ${over(r) ? 'text-red-700' : ''}`}>{span((r.elapsed_seconds ?? 0) * 1000)}</span><span className="block text-slate-600"><span>of</span> {span((r.target_minutes ?? 0) * 60_000)} <span>allowed</span></span></>}
            action={r.holding_step === null && canWork ? <OneTap action={patientLeft} fields={{ case_id: r.id }}>Patient has left</OneTap> : <Go href={`/discharge/${r.id}`} kind="plain">Open</Go>}>
            <Who id={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training} />
            {r.holding_step ? <span className={`block text-base ${stuck(r) ? 'font-semibold text-red-700' : 'font-medium text-slate-900'}`}><span>Waiting for</span>: <span>{r.holding_step}</span>{stuck(r) ? <>, <span>late by</span> {span((r.holding_late_seconds ?? 0) * 1000)}</> : null}</span> : <span className="block text-base font-semibold text-teal-800">Everything is done</span>}
            <span className="block text-base text-slate-600">{r.steps_closed} <span>of</span> {r.steps_total} <span>steps done</span>, <span data-keep-words>{r.consultant_name}</span></span>
          </Slip>))}</Group>
      ) : null}
      {planned.length > 0 ? (
        <Group title="Planned" n={planned.length}>{planned.map((r) => {
          const late = r.planned_on !== null && daysFrom(r.planned_on) < 0;
          return (
            <Slip key={r.id} stub={<Stub ticket={r.bed_code} icon="discharge" tone={late ? 'late' : undefined} />} side={r.planned_on ? <span className={late ? 'font-semibold text-red-700' : 'text-slate-600'}><span>{late ? 'Was to go on' : 'Goes home'}</span> {late ? dayMonth(r.planned_on) : dayWord(r.planned_on)}</span> : null} action={<Go href={`/inpatients/${r.admission_id}`} kind="plain">Open</Go>}>
              <Who id={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training} /><span className="block text-base text-slate-600" data-keep-words>{r.consultant_name}</span>
            </Slip>);
        })}</Group>
      ) : null}
      {left.length > 0 ? (
        <Group title="Went home today" n={left.length}>{left.map((r) => (
          <Slip key={r.id} stub={<Stub ticket={null} icon="discharge" />} side={r.left_at ? <span className="text-slate-600"><span>Left at</span> {clock(r.left_at)}</span> : null} action={<Go href={`/discharge/${r.id}`} kind="plain">Open</Go>}>
            <Who id={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training} /><span className={`block text-base ${over(r) ? 'text-red-700' : 'text-slate-600'}`}><span>It took</span> {span((r.elapsed_seconds ?? 0) * 1000)}</span>
          </Slip>))}</Group>
      ) : null}
    </div>
  );
}
