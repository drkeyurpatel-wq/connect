import { notFound } from 'next/navigation';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { DayStrip } from '@/components/line/DayStrip';
import { Group } from '@/components/line/Group';
import { NeedRow, type Need } from '@/components/line/NeedRow';
import { OneTap } from '@/components/line/OneTap';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { addDays, readDay, todayIST } from '@/lib/appointments';
import { clock } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { OT_STATUS, OUT_TO, otNextSteps } from '@/lib/ot';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { caseStep } from './actions';

type Row = {
  id: string; theatre_id: string; theatre_name: string; person_id: string; full_name: string; health1_id: string; consultant_name: string; procedure_text: string; slot_start: string; slot_end: string; slot_date: string; implant_ready: boolean | null; is_emergency: boolean; status: string; bed_code: string | null; readiness_percent: number | null; out_to: string | null;
  is_late: boolean; cancel_reason_name: string | null; is_training: boolean;
};
const HOW = ['"To be booked" are patients with an admission date and no theatre yet. Book them first.', 'Below is every operation of the day, theatre by theatre.', 'The button is the next step. Tap it when it happens; the ward and the family are told by themselves.', 'Red means the operation is late, or something is not ready.'];

/** The theatre list for one day: where each operation is, and the next step on the row. */
export default async function OtPage({ searchParams }: { searchParams: { date?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('ot.view')) notFound();
  const centre = role?.centre_id ?? getFilters().centre ?? null; const day = readDay(searchParams.date); const today = todayIST(); const canManage = permissions.has('ot.manage'); const crm = createClient().schema('crm');
  const from = addDays(day < today && day > addDays(today, -4) ? day : day === today ? today : addDays(day, -1), 0); const days = Array.from({ length: 6 }, (_, i) => addDays(from, i));
  let q = crm.from('ot_board_live').select('id, theatre_id, theatre_name, person_id, full_name, health1_id, consultant_name, procedure_text, slot_start, slot_end, slot_date, implant_ready, is_emergency, status, bed_code, readiness_percent, out_to, is_late, cancel_reason_name, is_training').gte('slot_date', days[0]).lte('slot_date', days[5]).order('theatre_order').order('theatre_name').order('slot_start').limit(800);
  if (centre) q = q.eq('centre_id', centre);
  const [{ data, error }, { data: wanted }] = await Promise.all([q, crm.rpc('surgery_needs', { p_what: 'theatre', p_centre: centre }), crm.rpc('log_read', { p_table: 'ot_booking', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const toBook = (wanted ?? []) as Need[];
  const all = (data ?? []) as Row[]; const rows = all.filter((r) => r.slot_date === day); const theatres = Array.from(new Map(rows.map((r) => [r.theatre_id, r.theatre_name])).entries()); const live = rows.filter((r) => r.status !== 'cancelled');

  return (
    <div>
      <AutoRefresh seconds={15} />
      <PageHead title="Theatre" how={{ id: 'theatre', steps: HOW }} action={canManage ? <Go href="/ot/new">Book an operation</Go> : null} sub={<><span>{live.length} {live.length === 1 ? 'operation' : 'operations'}</span>, <span>{live.filter((r) => r.status === 'out').length} finished</span></>} />
      {toBook.length > 0 ? <Group id="to-book" title="To be booked" n={toBook.length}>{toBook.map((n) => <NeedRow key={n.id} n={n} icon="theatre" href={canManage ? `/ot/new?patient=c:${n.id}` : null} verb="Book" />)}</Group> : null}
      {toBook.length > 0 ? <h2 className="mt-8 text-lg font-semibold">Operations of the day</h2> : null}
      <DayStrip path="/ot" current={day} days={days.map((d) => ({ day: d, n: all.filter((r) => r.slot_date === d && r.status !== 'cancelled').length }))} />
      {error ? <Failed /> : rows.length === 0 ? <Empty title="No operation is booked on this day" /> : theatres.map(([id, name]) => {
        const mine = rows.filter((r) => r.theatre_id === id);
        return (
          <Group key={id} title={name} n={mine.filter((r) => r.status !== 'cancelled').length} late={mine.some((r) => r.is_late)}>{mine.map((r) => {
            const over = r.status === 'out' || r.status === 'cancelled'; const next = otNextSteps(r.status)[0]; const direct = canManage && next && day === today && !(next.step === 'in_ot' && r.is_late);
            return (
              <Slip key={r.id} stub={<Stub ticket={null} icon="theatre" time={clock(r.slot_start)} tone={r.is_late ? 'late' : undefined} />}
                side={<span className={r.is_late ? 'font-semibold text-red-700' : r.status === 'booked' || over ? 'text-slate-600' : 'font-semibold text-teal-800'}><span>{OT_STATUS[r.status]}</span>{r.status === 'out' && r.out_to ? <>, <span>{OUT_TO[r.out_to]}</span></> : null}{r.is_late ? <>, <span>late</span></> : null}</span>}
                action={direct ? <OneTap action={caseStep} fields={{ booking_id: r.id, step: next.step }}>{next.label}</OneTap> : <Go href={`/ot/${r.id}`} kind={canManage && day === today && !over && r.status !== 'booked' ? 'main' : 'plain'}>{canManage && r.status === 'ended' ? 'Patient out' : 'Open'}</Go>}>
                <Who id={r.person_id} name={r.full_name} h1={r.health1_id} practice={r.is_training} />
                <span className={`block text-base font-medium ${r.status === 'cancelled' ? 'line-through' : ''}`} data-keep-words>{r.procedure_text}</span>
                <span className="block text-base text-slate-600"><span data-keep-words>{r.consultant_name}, {clock(r.slot_start)} - {clock(r.slot_end)}</span>, {r.bed_code ? <span data-keep-words>{r.bed_code}</span> : <span>not admitted yet</span>}</span>
                {r.cancel_reason_name ? <span className="block text-base"><span>Cancelled</span>: <span>{r.cancel_reason_name}</span></span> : null}
                {!over && (r.implant_ready === false || r.is_emergency || (r.readiness_percent !== null && r.readiness_percent < 100)) ? <span className="block text-base font-semibold text-red-700">{r.is_emergency ? <span>Emergency</span> : null}{r.implant_ready === false ? <span>{r.is_emergency ? ', ' : ''}<span>Implant not here yet</span></span> : null}{r.readiness_percent !== null && r.readiness_percent < 100 ? <span className="text-amber-800">{r.is_emergency || r.implant_ready === false ? ', ' : ''}<span>papers</span> {r.readiness_percent}%</span> : null}</span> : null}
              </Slip>);
          })}</Group>);
      })}
    </div>
  );
}
