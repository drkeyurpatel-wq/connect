import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Quiet, quietLink } from '@/components/line/Group';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { dayMonth, daysFrom, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { yearsOf, type StayRow } from '@/lib/stay';
import { createClient } from '@/lib/supabase/server';

type Row = StayRow & { id: string; person_id: string; full_name: string; health1_id: string; date_of_birth: string | null; gender: string | null; consultant_name: string; bed_code: string | null; ward_id: string | null; ward_name: string | null; procedure_text: string | null; plan_text: string | null; plan_is_today: boolean | null; late_tasks: number; is_training: boolean };
const HOW = ['Every patient in bed, ward by ward.', 'After the round, write the plan for today and the day the patient goes home.', 'Red means something is late or missing. Open the patient to put it right.'];

/** Patients in bed: today's plan, the day they go home, and what is missing. */
export default async function InpatientsPage({ searchParams }: { searchParams: { show?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const crm = createClient().schema('crm'); const canPlan = permissions.has('stay.plan');
  let q = crm.from('inpatient_live').select('id, person_id, full_name, health1_id, date_of_birth, gender, consultant_name, bed_code, ward_id, ward_name, procedure_text, plan_text, plan_is_today, late_tasks, is_training, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags').order('ward_order').order('ward_name').order('bed_code').limit(1000);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }] = await Promise.all([q, crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const rows = (data ?? []) as Row[];
  const wrong = (r: Row) => r.no_plan_today || r.no_discharge_date || r.long_stay || r.late_tasks > 0 || r.manual_flags.length > 0;
  const tab = searchParams.show === 'missing' || searchParams.show === 'home' ? searchParams.show : 'all';
  const home = rows.filter((r) => r.expected_discharge_on && daysFrom(r.expected_discharge_on) <= 1);
  const shown = tab === 'missing' ? rows.filter(wrong) : tab === 'home' ? home : rows;
  const wards = Array.from(new Map(shown.map((r) => [r.ward_id ?? '-', r.ward_name ?? '-'])).entries()).map(([key, label]) => ({ key, label, n: shown.filter((r) => (r.ward_id ?? '-') === key).length }));

  return (
    <div>
      <AutoRefresh seconds={30} />
      <PageHead title="Patients in bed" how={{ id: 'ward', steps: HOW }} action={permissions.has('stay.service') ? <Go href="/rounds">Start the round</Go> : null} sub={<><span>{rows.length} {rows.length === 1 ? 'patient' : 'patients'}</span>, <span>{home.length} going home by tomorrow</span></>} />
      <Quiet><Link href="/inpatients/handover" className={quietLink}>Shift handover</Link>{centre ? <Link href={`/inpatients/wall?centre=${centre}`} className={quietLink}>Wall screen</Link> : null}</Quiet>
      {error ? <Failed /> : (
        <>
          <Tabs label="Patients in bed" current={tab} tabs={[{ key: 'all', label: 'Everyone', href: '/inpatients', n: rows.length }, { key: 'missing', label: 'Something is missing', href: '/inpatients?show=missing', n: rows.filter(wrong).length, late: rows.filter(wrong).length }, { key: 'home', label: 'Going home soon', href: '/inpatients?show=home', n: home.length }]} />
          {shown.length === 0 ? <Empty title={tab === 'all' ? 'Nobody is in bed right now' : tab === 'home' ? 'Nobody goes home today or tomorrow' : 'Nothing is missing'} /> : (
            <>
              {shown.length > 6 ? <ListFilter list="ward-list" label="Name, bed or doctor" groups={wards} /> : null}
              <ul id="ward-list" className="mt-4 space-y-2.5">{shown.map((r) => {
                const goes = r.expected_discharge_on; const over = goes !== null && daysFrom(goes) < 0;
                return (
                  <Slip key={r.id} group={r.ward_id ?? '-'} stub={<Stub ticket={r.bed_code} icon="beds" tone={wrong(r) ? 'late' : undefined} />}
                    side={<><span className="block text-slate-600"><span>Day</span> {r.day_of_stay}</span>{goes ? <span className={over ? 'block font-semibold text-red-700' : 'block text-slate-600'}><span>{over ? 'Was to go on' : 'Goes home'}</span> {over ? dayMonth(goes) : dayWord(goes)}</span> : <span className="block font-semibold text-red-700">No day for going home</span>}</>}
                    action={canPlan && r.no_plan_today ? <Go href={`/inpatients/${r.id}`}>Write the plan</Go> : <Go href={`/inpatients/${r.id}`} kind="plain">Open</Go>}>
                    <Who id={r.person_id} name={r.full_name} age={yearsOf(r.date_of_birth)} sex={r.gender} h1={r.health1_id} practice={r.is_training} />
                    <span className="block text-base text-slate-600" data-keep-words>{[r.consultant_name, r.procedure_text].filter(Boolean).join(', ')}</span>
                    {r.plan_is_today && r.plan_text ? <span className="line-clamp-2 text-base text-slate-900" data-keep-words>{r.plan_text}</span> : <span className="block text-base font-semibold text-red-700">No plan for today</span>}
                    {r.late_tasks > 0 || r.manual_flags.length > 0 ? <span className="block text-base font-semibold text-red-700">{r.late_tasks > 0 ? <>{r.late_tasks} <span>late for this patient</span></> : null}{r.manual_flags.map((f) => <span key={f}>{r.late_tasks > 0 ? ', ' : ''}<span>{f}</span></span>)}</span> : null}
                  </Slip>);
              })}</ul>
            </>
          )}
        </>
      )}
    </div>
  );
}
