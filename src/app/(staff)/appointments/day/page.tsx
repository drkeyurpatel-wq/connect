import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { PatientCell, SubHead, Table, type TCol } from '@/components/hq/Table';
import { btn } from '@/components/hq/ui';
import { DayStrip } from '@/components/line/DayStrip';
import { DoctorFilter } from '@/components/line/DoctorFilter';
import { ListFilter } from '@/components/line/ListFilter';
import { Panels, type Panel } from '@/components/line/Panels';
import { Failed } from '@/components/line/Slip';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { clock, dayWord } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { plain, place, sexAge } from '@/lib/line';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CheckInButton } from '../../opd/OpdForms';

type Row = {
  id: string; person_id: string; name: string; h1: string; age: number | null; sex: string | null; at: string; doctor: string | null; type: string | null; type_code: string | null; status: string; confirmed: boolean; practice: boolean; centre: string | null;
  visit_id: string | null; visit_status: string | null; call_id: string | null; call_code: string | null; tried: number | null;
};
type Day = { day: string; today: string; rows: Row[]; doctors: { id: string; name: string; n: number }[]; days: { day: string; n: number }[] };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One day of appointments as a sheet: who is coming, to whom and when, who came, and who did not. Any day, also past ones. */
export default async function DaySheetPage({ searchParams }: { searchParams: { date?: string; day?: string; doctor?: string; tab?: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('appointment.view')) notFound();
  const day = searchParams.day === 'tomorrow' ? addDays(todayIST(), 1) : readDay(searchParams.date);
  const doctor = searchParams.doctor && uuid.test(searchParams.doctor) ? searchParams.doctor : null;
  const { data, error } = await createClient().schema('crm').rpc('appointments_day', { p_centre: role?.centre_id ?? getFilters().centre ?? null, p_day: day, p_consultant: doctor });
  const d = data as Day | null;
  const of = (...status: string[]) => d?.rows.filter((r) => status.includes(r.status)) ?? [];
  const booked = of('booked'); const came = of('arrived', 'completed'); const missed = of('no_show'); const cancelled = of('cancelled');
  const canCheckIn = permissions.has('opd.manage') && day === d?.today; const seeOpd = permissions.has('opd.view');
  const cols: TCol<Row>[] = [
    { key: 't', label: 'Time', w: 84, cell: (r) => <b className="whitespace-nowrap font-semibold tabular-nums" data-keep-words>{clock(r.at)}</b> },
    { key: 'p', label: 'Patient', main: true, cell: (r) => <PatientCell name={r.name} h1={r.h1} age={sexAge(r.age, r.sex)} /> },
    { key: 'd', label: 'Doctor', cell: (r) => <span data-keep-words>{plain(r.doctor)}{r.centre ? <span className="block text-xs text-slate-500">{place(r.centre)}</span> : null}</span> },
    { key: 'y', label: 'Visit', cell: (r) => r.type ?? '–' },
    { key: 's', label: 'State', cell: (r) => (r.status === 'booked' ? r.confirmed ? <span className="font-medium text-emerald-700">Said they are coming</span> : <span className="text-slate-600"><span>Not confirmed yet</span>{r.tried ? <>, <span>tried</span> {r.tried}</> : null}</span>
      : r.status === 'no_show' ? <span className={r.call_id ? 'font-medium text-amber-800' : 'text-slate-600'}>{r.call_id ? 'To be called' : 'Did not come'}</span> : r.status === 'cancelled' ? 'Cancelled' : <span className="text-slate-600">Came</span>) },
    { key: 'go', label: '', act: true, cell: (r) => (r.status === 'booked' && canCheckIn && r.type_code !== 'TELECONSULT' ? <CheckInButton appointmentId={r.id} /> : r.call_id ? <Link href={`/do/${r.call_id}`} className={btn('main')}>Call</Link> : <Link href={r.visit_id && seeOpd ? `/opd/${r.visit_id}` : `/appointments/${r.id}`} className={btn()}>Open</Link>) },
  ];
  const list = (key: string, rows: Row[], none: string) => <>{rows.length > 8 ? <ListFilter list={`appt-${key}`} label="Name, doctor or kind of visit" /> : null}<Table id={`appt-${key}`} cols={cols} rows={rows} href={(r) => `/appointments/${r.id}`} none={none} /></>;
  const panels: Panel[] = !d ? [] : [
    { key: 'booked', label: 'To come', n: booked.length, node: list('booked', booked, came.length + missed.length > 0 ? 'Nobody else is to come.' : 'Nobody is booked on this day.') },
    ...(came.length > 0 ? [{ key: 'came', label: 'Came', n: came.length, node: list('came', came, '') }] : []),
    ...(missed.length > 0 ? [{ key: 'missed', label: 'Did not come', n: missed.length, late: missed.some((r) => r.call_id), node: list('missed', missed, '') }] : []),
    ...(cancelled.length > 0 ? [{ key: 'cancelled', label: 'Cancelled', n: cancelled.length, node: list('cancelled', cancelled, '') }] : []),
  ];
  const unsure = booked.filter((r) => !r.confirmed).length;

  return (
    <div>
      <SubHead back="Appointments" backTo="/appointments" title="Day sheet"
        note={d ? <><span className="capitalize">{dayWord(d.day)}</span>, <span>{booked.length + came.length + missed.length} booked</span>{d.day > d.today && unsure > 0 ? <>, <span>{unsure} not confirmed</span></> : null}</> : null}>
        {permissions.has('appointment.manage') ? <Link href="/appointments/new" className={btn('main')}>Book an appointment</Link> : null}
      </SubHead>
      {error || !d ? <Failed /> : (
        <>
          <div className="mt-3"><DayStrip path="/appointments/day" days={d.days} current={d.day} keep={doctor ? { doctor } : undefined} /></div>
          <Panels key={d.day} label="Appointments of the day" panels={panels} first={panels.some((p) => p.key === searchParams.tab) ? (searchParams.tab as string) : booked.length === 0 && came.length > 0 ? 'came' : 'booked'}>
            {d.doctors.length > 1 || doctor ? <DoctorFilter doctors={d.doctors.map((x) => ({ ...x, name: plain(x.name) }))} current={doctor ?? ''} /> : null}
          </Panels>
        </>
      )}
    </div>
  );
}
