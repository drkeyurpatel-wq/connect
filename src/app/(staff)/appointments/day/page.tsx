import { notFound } from 'next/navigation';
import { DayStrip } from '@/components/line/DayStrip';
import { DoctorFilter } from '@/components/line/DoctorFilter';
import { ListFilter } from '@/components/line/ListFilter';
import { PageHead } from '@/components/line/PageHead';
import { Panels, type Panel } from '@/components/line/Panels';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { clock, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CheckInButton } from '../../opd/OpdForms';

type Row = {
  id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; at: string; doctor: string | null; type: string | null; type_code: string | null; status: string; confirmed: boolean; practice: boolean; centre: string | null;
  visit_id: string | null; visit_status: string | null; call_id: string | null; call_code: string | null; tried: number | null;
};
type Day = { day: string; today: string; rows: Row[]; doctors: { id: string; name: string; n: number }[]; days: { day: string; n: number }[] };
const HOW = ['The buttons at the top are the days. The number is how many are booked.', 'The day before, tap "Call" to ask if the patient is coming.', 'On the day, tap "Check in" when the patient is at the desk.'];
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Who is coming on a day, and the one thing to do for each: call to confirm, check in, or call the patient who did not come. */
export default async function AppointmentsPage({ searchParams }: { searchParams: { date?: string; day?: string; doctor?: string; tab?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('appointment.view')) notFound();
  const day = searchParams.day === 'tomorrow' ? addDays(todayIST(), 1) : readDay(searchParams.date);
  const doctor = searchParams.doctor && uuid.test(searchParams.doctor) ? searchParams.doctor : null;
  const { data, error } = await createClient().schema('crm').rpc('appointments_day', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_day: day, p_consultant: doctor });
  const d = data as Day | null;
  const of = (...status: string[]) => d?.rows.filter((r) => status.includes(r.status)) ?? [];
  const booked = of('booked'); const came = of('arrived', 'completed'); const missed = of('no_show'); const cancelled = of('cancelled');
  const canCheckIn = permissions.has('opd.manage') && day === d?.today; const seeOpd = permissions.has('opd.view');

  const row = (r: Row) => {
    const action = r.status === 'booked' && canCheckIn && r.type_code !== 'TELECONSULT' ? <CheckInButton appointmentId={r.id} /> : r.call_id ? <Go href={`/do/${r.call_id}`}>Call</Go>
      : r.visit_id && seeOpd ? <Go href={`/opd/${r.visit_id}`} kind="plain">Open</Go> : <Go href={`/appointments/${r.id}`} kind="plain">Open</Go>;
    const side = r.status === 'booked' ? r.confirmed ? <span className="text-teal-800">Said they are coming</span> : r.call_id ? <span className="text-slate-600"><span>Not confirmed yet</span>{r.tried ? <>, <span>tried</span> {r.tried}</> : null}</span> : null
      : r.status === 'no_show' && r.call_id ? <span className="text-amber-800">To be called</span> : null;
    return (
      <Slip key={r.id} stub={<Stub ticket={null} icon="appointments" time={clock(r.at)} tone={r.status === 'no_show' ? 'soon' : undefined} />} side={side} action={action}>
        <Who id={r.person_id} name={r.name} age={r.age} sex={r.sex} h1={r.h1} practice={r.practice} />
        <span className="block text-base text-slate-900" data-keep-words>{r.doctor}</span><span className="block text-base text-slate-600">{r.type ? <span>{r.type}</span> : null}{r.centre ? <span data-keep-words>, {r.centre}</span> : null}</span>
      </Slip>);
  };
  const list = (key: string, rows: Row[], empty: React.ReactNode) => (rows.length === 0 ? empty : (
    <>
      {rows.length > 8 ? <ListFilter list={`appt-${key}`} label="Name of the patient" /> : null}
      <ul id={`appt-${key}`} className="mt-4 space-y-2.5">{rows.map(row)}</ul>
    </>));
  const panels: Panel[] = !d ? [] : [
    { key: 'booked', label: 'Booked', n: booked.length, node: list('booked', booked, came.length + missed.length > 0 ? <Empty title="Nobody else is to come" /> : <Empty title="Nobody is booked on this day">Tap &quot;Book an appointment&quot; to add one.</Empty>) },
    ...(came.length > 0 ? [{ key: 'came', label: 'Came', n: came.length, node: list('came', came, null) }] : []),
    ...(missed.length > 0 ? [{ key: 'missed', label: 'Did not come', n: missed.length, late: missed.some((r) => r.call_id), node: list('missed', missed, null) }] : []),
    ...(cancelled.length > 0 ? [{ key: 'cancelled', label: 'Cancelled', n: cancelled.length, node: list('cancelled', cancelled, null) }] : []),
  ];
  const unsure = booked.filter((r) => !r.confirmed).length;

  return (
    <div>
      <PageHead title="Day sheet" how={{ id: 'appointments', steps: HOW }} action={permissions.has('appointment.manage') ? <Go href="/appointments/new">Book an appointment</Go> : null}
        sub={d ? <><span className="capitalize">{dayWord(d.day)}</span>: <span>{booked.length + came.length + missed.length} booked</span>{d.day > d.today && unsure > 0 ? <>, <span>{unsure} not confirmed</span></> : null}</> : null} />
      {error || !d ? <Failed /> : (
        <>
          <DayStrip path="/appointments/day" days={d.days} current={d.day} keep={doctor ? { doctor } : undefined} />
          {d.doctors.length > 1 || doctor ? <DoctorFilter doctors={d.doctors} current={doctor ?? ''} /> : null}
          <Panels key={d.day} label="Appointments of the day" panels={panels} first={panels.some((p) => p.key === searchParams.tab) ? (searchParams.tab as string) : booked.length === 0 && came.length > 0 ? 'came' : 'booked'} />
        </>
      )}
    </div>
  );
}
