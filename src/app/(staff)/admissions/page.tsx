import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import type { FreeBed } from '@/components/line/BedPick';
import { Group } from '@/components/line/Group';
import { OneTap } from '@/components/line/OneTap';
import { PageHead } from '@/components/line/PageHead';
import { Empty, Failed, Go, Slip, Stub, Who } from '@/components/line/Slip';
import { addDays, todayIST } from '@/lib/appointments';
import { ADMISSION_TYPE } from '@/lib/beds';
import { clock, dayMonth, span } from '@/lib/due';
import { getFilters } from '@/lib/filters';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { GiveBed } from '../beds/BedForms';
import { markArrived, wardAccept } from '../beds/actions';

type Stay = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; admission_case_id: string | null; consultant_name: string; admission_type: string; status: string; arrived_at: string; admitted_at: string | null; ward_accepted_at: string | null; current_bed_id: string | null; bed_code: string | null; ward_name: string | null; is_training: boolean };
type Coming = { id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; consultant_name: string; procedure_name: string | null; procedure_text: string | null; planned_admission_on: string; room_type: string | null; is_training: boolean };
type Ready = { admission_case_id: string; items_total: number; items_ok: number; items_blocked: number; items_late: number };
type Bed = { id: string; centre_id: string; code: string; ward_name: string; status: string; reserved_case_id: string | null };
const HOW = ['When the patient reaches the hospital, tap "Patient arrived".', 'Give a bed. The ward is told by itself.', 'The nurse taps "Received" when the patient is in the ward.'];

/** Coming in: who needs a bed now, whom the ward has to receive, and who is expected today and tomorrow. */
export default async function AdmissionsPage() {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const canAdmit = permissions.has('admission.manage'); const centre = role?.centre_id ?? getFilters().centre ?? null;
  const today = todayIST(); const tomorrow = addDays(today, 1); const crm = createClient().schema('crm');
  let sq = crm.from('admission_live').select('id, centre_id, person_id, full_name, health1_id, admission_case_id, consultant_name, admission_type, status, arrived_at, admitted_at, ward_accepted_at, current_bed_id, bed_code, ward_name, is_training').in('status', ['arrived', 'admitted']).order('arrived_at').limit(1000);
  let eq = crm.from('admission_case_live').select('id, centre_id, person_id, full_name, health1_id, consultant_name, procedure_name, procedure_text, planned_admission_on, room_type, is_training').is('closed_at', null).not('planned_admission_on', 'is', null).lte('planned_admission_on', tomorrow).order('planned_admission_on').limit(500);
  let bq = crm.from('bed_live').select('id, centre_id, code, ward_name, status, reserved_case_id').in('status', ['ready', 'reserved']).order('ward_order').order('code').limit(1000);
  const tq = crm.from('task_live').select('subject_id, task_type_code, due_at').in('task_type_code', ['ADMIT_TO_BED', 'WARD_ACCEPT']).eq('status', 'open').limit(500);
  if (centre) { sq = sq.eq('centre_id', centre); eq = eq.eq('centre_id', centre); bq = bq.eq('centre_id', centre); }
  const [s, e, b, r, t] = await Promise.all([sq, eq, bq, crm.from('checklist_summary').select('admission_case_id, items_total, items_ok, items_blocked, items_late').lte('admit_on', tomorrow).gte('admit_on', addDays(today, -14)).limit(1000), tq,
    crm.rpc('log_read', { p_table: 'admission', p_row_id: null, p_person_id: null, p_centre_id: centre ?? profile.home_centre_id })]);
  const all = (s.data ?? []) as Stay[]; const beds = (b.data ?? []) as Bed[]; const ready = (r.data ?? []) as Ready[];
  const due = new Map(((t.data ?? []) as { subject_id: string; due_at: string | null }[]).map((x) => [x.subject_id, x.due_at]));
  const inHospital = new Set(all.map((x) => x.admission_case_id));
  const coming = ((e.data ?? []) as Coming[]).filter((x) => !inHospital.has(x.id));
  const now = Date.now(); const late = (x: { id: string }) => { const d = due.get(x.id); return Boolean(d && Date.parse(d) < now); };
  const waiting = all.filter((x) => x.status === 'arrived'); const receive = all.filter((x) => x.status === 'admitted' && !x.ward_accepted_at); const done = all.filter((x) => x.status === 'admitted' && x.ward_accepted_at && (x.admitted_at ?? '') >= new Date(`${today}T00:00:00+05:30`).toISOString());
  const overdue = coming.filter((x) => x.planned_admission_on < today); const forToday = coming.filter((x) => x.planned_admission_on === today); const forTomorrow = coming.filter((x) => x.planned_admission_on === tomorrow);
  const free = (c: string): FreeBed[] => beds.filter((x) => x.centre_id === c && x.status === 'ready').map((x) => ({ id: x.id, code: x.code, ward: x.ward_name }));
  const heldFor = (id: string | null) => { const h = id ? beds.find((x) => x.reserved_case_id === id) : undefined; return h ? { id: h.id, code: h.code, ward: h.ward_name } : undefined; };

  const row = (x: Coming) => {
    const sm = ready.find((y) => y.admission_case_id === x.id); const held = heldFor(x.id); const missed = x.planned_admission_on < today;
    return (
      <Slip key={x.id} stub={<Stub ticket={held?.code ?? null} icon="arrivals" tone={missed ? 'late' : undefined} />}
        side={missed ? <span className="font-semibold text-red-700"><span>Was to come on</span> {dayMonth(x.planned_admission_on)}</span> : sm ? <span className={sm.items_blocked + sm.items_late > 0 ? 'font-semibold text-red-700' : 'text-slate-600'}>{sm.items_ok} <span>of</span> {sm.items_total} <span>papers ready</span></span> : null}
        action={canAdmit && x.planned_admission_on <= today ? <OneTap action={markArrived} fields={{ case_id: x.id }}>Patient arrived</OneTap> : <Go href={`/cases/${x.id}`} kind="plain">Open</Go>}>
        <Who id={x.person_id} name={x.full_name} h1={x.health1_id} practice={x.is_training} />
        <span className="block text-base text-slate-900"><Link href={`/cases/${x.id}`} className="underline-offset-4 hover:underline" data-keep-words>{x.procedure_name ?? x.procedure_text ?? 'Admission'}</Link></span>
        <span className="block text-base text-slate-600"><span data-keep-words>{x.consultant_name}</span>{held ? null : <>, <span className="text-amber-800">no bed kept yet</span></>}</span>
      </Slip>);
  };

  return (
    <div>
      <AutoRefresh seconds={15} />
      <PageHead title="Coming in" how={{ id: 'arrivals', steps: HOW }} action={canAdmit ? <Go href="/admissions/direct">Emergency or direct</Go> : null} sub={<><span>{coming.length} expected</span>, <span>{beds.filter((x) => x.status === 'ready').length} beds free</span></>} />
      {s.error || e.error ? <Failed /> : all.length + coming.length === 0 || waiting.length + receive.length + coming.length + done.length === 0 ? <Empty title="Nobody is coming in today or tomorrow">A patient comes here when an admission date is fixed on the surgery patient’s page.</Empty> : null}
      {waiting.length > 0 ? (
        <Group title="Waiting for a bed" n={waiting.length} late={waiting.some(late)}>{waiting.map((x) => (
          <Slip key={x.id} stub={<Stub ticket={null} icon="beds" tone={late(x) ? 'late' : 'soon'} />} side={<span className={late(x) ? 'font-semibold text-red-700' : 'text-slate-600'}><span>Waiting</span> {span(now - Date.parse(x.arrived_at))}</span>}
            below={canAdmit ? <GiveBed admission={x.id} beds={free(x.centre_id)} held={heldFor(x.admission_case_id)} /> : null}>
            <Who id={x.person_id} name={x.full_name} h1={x.health1_id} practice={x.is_training} />
            <span className="block text-base text-slate-600"><span data-keep-words>{x.consultant_name}</span>, <span>{ADMISSION_TYPE[x.admission_type] ?? x.admission_type}</span></span>
          </Slip>))}</Group>
      ) : null}
      {receive.length > 0 ? (
        <Group title="In bed, the ward has to receive" n={receive.length} late={receive.some(late)}>{receive.map((x) => (
          <Slip key={x.id} stub={<Stub ticket={x.bed_code} icon="beds" tone={late(x) ? 'late' : undefined} />} side={x.admitted_at ? <span className={late(x) ? 'font-semibold text-red-700' : 'text-slate-600'}><span>In bed since</span> {clock(x.admitted_at)}</span> : null}
            action={canAdmit ? <OneTap action={wardAccept} fields={{ admission_id: x.id }}>Received</OneTap> : null}>
            <Who id={x.person_id} name={x.full_name} h1={x.health1_id} practice={x.is_training} />
            <span className="block text-base text-slate-600" data-keep-words>{x.ward_name}, {x.consultant_name}</span>
          </Slip>))}</Group>
      ) : null}
      {overdue.length > 0 ? <Group title="Did not come yet" n={overdue.length} late>{overdue.map(row)}</Group> : null}
      {forToday.length > 0 ? <Group title="Expected today" n={forToday.length}>{forToday.map(row)}</Group> : null}
      {forTomorrow.length > 0 ? <Group title="Expected tomorrow" n={forTomorrow.length}>{forTomorrow.map(row)}</Group> : null}
      {done.length > 0 ? (
        <Group title="Admitted today" n={done.length}>{done.map((x) => (
          <Slip key={x.id} stub={<Stub ticket={x.bed_code} icon="beds" />} action={<Go href={`/inpatients/${x.id}`} kind="plain">Open</Go>}>
            <Who id={x.person_id} name={x.full_name} h1={x.health1_id} practice={x.is_training} /><span className="block text-base text-slate-600" data-keep-words>{x.ward_name}, {x.consultant_name}</span>
          </Slip>))}</Group>
      ) : null}
    </div>
  );
}
