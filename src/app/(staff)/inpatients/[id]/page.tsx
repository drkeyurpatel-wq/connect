import { notFound } from 'next/navigation';
import Link from '@/components/shared/Link';
import { Quiet, quietLink } from '@/components/line/Group';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { OneTap } from '@/components/line/OneTap';
import { DueText, Go, Stub } from '@/components/line/Slip';
import { Tabs } from '@/components/line/Tabs';
import { InsurancePanel } from '@/components/staff/InsurancePanel';
import { PAYER_LABEL } from '@/lib/beds';
import { clock, dayMonth, daysFrom, dayWord, dueOf } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { yearsOf, type StayRow } from '@/lib/stay';
import { createClient } from '@/lib/supabase/server';
import { shortTitle } from '@/lib/task-title';
import { DayForm, FitForm } from '../../discharge/DischargeForms';
import { orderStep } from '../../diagnostics/actions';
import { closeRequest, setFlag } from '../actions';
import { AnswerOpinion, CloseComplaint, ComplaintForm, FlagForm, OpinionForm, OrderForm, PlanForm, RequestForm, RoundForm } from '../StayForms';
import { FamilyCard } from './FamilyCard';
import { VisitorCard } from './VisitorCard';

type Stay = StayRow & {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; date_of_birth: string | null; gender: string | null; admission_case_id: string | null; consultant_name: string; speciality_name: string | null; payer_type: string | null; admitted_at: string; current_bed_id: string | null; bed_code: string | null;
  ward_name: string | null; procedure_text: string | null; plan_text: string | null; plan_is_today: boolean | null; is_training: boolean;
};
type Flag = { id: string; note: string | null; flag_type: { code: string; name: string; is_automatic: boolean } | null };
type Crm = ReturnType<ReturnType<typeof createClient>['schema']>;
type Has = Set<string>;
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TABS = ['tests', 'needs', 'family', 'insurance'] as const;
const box = 'rounded-lg border border-slate-300 p-4'; const summary = 'min-h-8 cursor-pointer text-lg font-semibold';

/** One patient in bed: today's plan, going home, tests, what the patient needs, and the family. */
export default async function StayPage({ params, searchParams }: { params: { id: string }; searchParams: { tab?: string } }) {
  const { permissions: has } = await requireStaff();
  if (!has.has('bed.view') || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: fl }, { data: ex }, { data: dc }, { count }] = await Promise.all([
    crm.from('inpatient_live').select('id, centre_id, person_id, full_name, health1_id, date_of_birth, gender, admission_case_id, consultant_name, speciality_name, payer_type, admitted_at, current_bed_id, bed_code, ward_name, procedure_text, plan_text, plan_is_today, is_training, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags').eq('id', params.id).maybeSingle(),
    crm.from('flag').select('id, note, flag_type:flag_type_id(code, name, is_automatic)').eq('admission_id', params.id).is('cleared_at', null).is('deleted_at', null).order('raised_at'),
    crm.from('stay_experience_live').select('waitingrequests, waitingcomplaints').eq('admission_id', params.id).maybeSingle(),
    crm.from('discharge_case').select('id, status, planned_on').eq('admission_id', params.id).is('deleted_at', null).maybeSingle(),
    crm.from('care_order').select('id', { count: 'exact', head: true }).eq('admission_id', params.id).is('deleted_at', null).in('status', ['ordered', 'taken']),
    crm.rpc('log_read', { p_table: 'admission', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const s = data as Stay | null;
  if (!s) notFound();
  const flags = ((fl ?? []) as unknown as Flag[]).filter((f) => f.flag_type); const needs = ex as { waitingrequests: number; waitingcomplaints: number } | null;
  const leaving = dc as { id: string; status: string; planned_on: string | null } | null;
  const insurance = has.has('cashless.view') && s.payer_type !== 'cash';
  const tab = TABS.find((t) => t === searchParams.tab && (t !== 'insurance' || insurance)) ?? 'now'; const at = (t: string) => `/inpatients/${s.id}?tab=${t}`;
  const goes = s.expected_discharge_on; const over = goes !== null && daysFrom(goes) < 0;

  return (
    <div>
      <Back href="/inpatients">Patients in bed</Back>
      <HeadSlip stub={<Stub ticket={s.bed_code} icon="beds" tone={s.no_plan_today || over ? 'late' : undefined} />} person={s.person_id} name={s.full_name} age={yearsOf(s.date_of_birth)} sex={s.gender} h1={s.health1_id} practice={s.is_training}
        side={leaving && leaving.status === 'in_progress' ? <Go href={`/discharge/${leaving.id}`}>Going home: open the steps</Go> : null}>
        {s.procedure_text ? <p className="text-lg font-semibold" data-keep-words>{s.procedure_text}</p> : null}
        <p className="text-base text-slate-600"><span data-keep-words>{[s.consultant_name, s.speciality_name, s.ward_name].filter(Boolean).join(', ')}</span>{s.payer_type ? <>, <span>{PAYER_LABEL[s.payer_type] ?? s.payer_type}</span></> : null}</p>
        <p className="text-base font-medium"><span>Day</span> {s.day_of_stay}, {goes ? <span className={over ? 'text-red-700' : ''}><span>{over ? 'was to go home on' : 'goes home'}</span> {over ? dayMonth(goes) : dayWord(goes)}</span> : <span className="text-red-700">no day for going home yet</span>}</p>
        {flags.filter((f) => !f.flag_type?.is_automatic || !/PLAN|DATE|LONG/.test(f.flag_type.code)).map((f) => (
          <div key={f.id} className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg bg-red-50 px-3 py-2 text-base text-red-900"><span className="min-w-0 flex-1"><span className="font-semibold">{f.flag_type?.name}</span>{f.note ? <span data-keep-words>: {f.note}</span> : null}</span>
            {has.has('stay.flag') && f.flag_type && !f.flag_type.is_automatic ? <OneTap action={setFlag} fields={{ admission_id: s.id, flag_code: f.flag_type.code, raise: 'no' }} kind="plain">Remove</OneTap> : null}</div>))}
      </HeadSlip>
      <Tabs label="Parts of this page" current={tab} tabs={[
        { key: 'now', label: 'Today', href: `/inpatients/${s.id}` }, { key: 'tests', label: 'Tests', href: at('tests'), n: count ?? 0 }, { key: 'needs', label: 'Requests and complaints', href: at('needs'), n: (needs?.waitingrequests ?? 0) + (needs?.waitingcomplaints ?? 0), late: needs?.waitingcomplaints },
        { key: 'family', label: 'Family and passes', href: at('family') }, ...(insurance ? [{ key: 'insurance', label: 'Insurance', href: at('insurance') }] : []),
      ]} />
      {tab === 'now' ? <Today s={s} flags={flags} leaving={leaving} has={has} crm={crm} /> : tab === 'tests' ? <Tests s={s} has={has} crm={crm} /> : tab === 'needs' ? <Needs s={s} has={has} crm={crm} /> : tab === 'family' ? <Family s={s} has={has} />
        : <div className="mt-5 max-w-3xl"><InsurancePanel stayId={s.id} caseId={s.admission_case_id ?? undefined} payerType={s.payer_type} canManage={has.has('cashless.manage')} /></div>}
    </div>
  );
}

async function Today({ s, flags, leaving, has, crm }: { s: Stay; flags: Flag[]; leaving: { id: string; status: string; planned_on: string | null } | null; has: Has; crm: Crm }) {
  const canPlan = has.has('stay.plan'); const written = Boolean(s.plan_is_today && s.plan_text);
  const [{ data: ts }, { data: ps }, { data: ft }] = await Promise.all([
    crm.from('task_live').select('id, title, due_at, colour, owner_role_name, task_type_code').eq('person_id', s.person_id).eq('status', 'open').order('due_at', { nullsFirst: false }).limit(60),
    crm.from('daily_plan').select('id, plan_date, plan_text').eq('admission_id', s.id).is('deleted_at', null).order('plan_date', { ascending: false }).limit(30),
    has.has('stay.flag') ? crm.from('flag_type').select('code, name').eq('active', true).eq('is_automatic', false).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
  ]);
  const waiting = (ts ?? []) as (TaskRow & { task_type_code: string })[]; const tasks = waiting.filter((t) => t.task_type_code !== 'CHECKLIST_ITEM'); const papers = waiting.length - tasks.length; const seePapers = Boolean(s.admission_case_id) && (has.has('checklist.work') || has.has('case.view')); const plans = ((ps ?? []) as { id: string; plan_date: string; plan_text: string }[]).filter((p) => daysFrom(p.plan_date) < 0);
  const open = new Set(flags.map((f) => f.flag_type?.code)); const types = ((ft ?? []) as { code: string; name: string }[]).filter((t) => !open.has(t.code)).map((t) => ({ value: t.code, label: t.name }));
  const goes = s.expected_discharge_on && daysFrom(s.expected_discharge_on) >= 0 ? s.expected_discharge_on : '';
  return (
    <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <div className="min-w-0 space-y-6">
        <section className={canPlan && !written ? 'rounded-lg border-2 border-teal-700 p-4' : box}>
          <h2 className="text-lg font-semibold">Plan for today</h2>
          {written ? <p className="mt-1 whitespace-pre-line break-words text-lg" data-keep-words>{s.plan_text}</p> : canPlan ? null : <p className="mt-1 text-base font-semibold text-red-700">No plan for today yet</p>}
          {canPlan ? written ? <details className="mt-3"><summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-medium text-teal-800">Change the plan</summary><div className="mt-2"><PlanForm key={s.plan_text} stay={s.id} plan={s.plan_text ?? ''} goes={goes} /></div></details> : <div className="mt-3"><PlanForm stay={s.id} plan="" goes={goes} /></div> : null}
        </section>
        <section id="discharge" className={`${box} scroll-mt-20`}>
          <h2 className="text-lg font-semibold">Going home</h2>
          {leaving && leaving.status !== 'planned' ? <p className="mt-3"><Go href={`/discharge/${leaving.id}`}>Open the steps</Go></p> : (
            <>
              <p className="mt-1 text-base text-slate-600">{leaving?.planned_on ? <><span>Planned for</span> {dayWord(leaving.planned_on)}</> : 'Not planned yet'}</p>
              {has.has('discharge.mark') ? (
                <div className="mt-3 space-y-3">
                  <details className={box}><summary className={summary}>Fit to go home now</summary><div className="mt-4"><FitForm admission={s.id} /></div></details>
                  <details className={box}><summary className={summary}>{leaving?.planned_on ? 'Change the day' : 'Plan the day'}</summary><div className="mt-4"><DayForm key={leaving?.planned_on} admission={s.id} current={leaving?.planned_on ?? goes} /></div></details>
                </div>) : null}
            </>)}
        </section>
        {types.length > 0 ? <details className={box}><summary className={summary}>Something everyone should know</summary><div className="mt-4"><FlagForm key={flags.length} stay={s.id} flags={types} /></div></details> : null}
        {plans.length > 0 ? <details className="text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">Plans of the days before</summary><ol className="divide-y divide-slate-200 border-y border-slate-200">{plans.map((p) => <li key={p.id} className="py-2.5"><span className="font-medium" data-keep-words>{dayWord(p.plan_date)}</span><span className="block whitespace-pre-line break-words" data-keep-words>{p.plan_text}</span></li>)}</ol></details> : null}
      </div>
      <section className="min-w-0">
        <h2 className="text-lg font-semibold"><span>Waiting for this patient</span> <span className="font-normal text-slate-600">{tasks.length}</span></h2>
        {tasks.length === 0 && papers === 0 ? <p className="mt-1 text-base text-slate-600">Nothing is waiting.</p> : null}
        {papers > 0 ? <p className="flex flex-wrap items-baseline justify-between gap-x-4 border-b border-slate-200 py-2.5 text-base"><span className="font-medium">{papers} <span>{papers === 1 ? 'paper before the operation is not ready' : 'papers before the operation are not ready'}</span></span>{seePapers ? <Link href={`/cases/${s.admission_case_id}/checklist`} className={quietLink}>Open the list</Link> : null}</p> : null}
        {tasks.length > 0 ? <TaskList rows={tasks.slice(0, 8)} /> : null}
        {tasks.length > 8 ? <details className="text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800"><span>Show all</span></summary><TaskList rows={tasks.slice(8)} /></details> : null}
        <Quiet>{s.current_bed_id ? <Link href={`/beds/${s.current_bed_id}`} className={quietLink}>Move to another bed</Link> : null}{seePapers && papers === 0 ? <Link href={`/cases/${s.admission_case_id}/checklist`} className={quietLink}>Papers for the admission</Link> : null}</Quiet>
      </section>
    </div>
  );
}
type TaskRow = { id: string; title: string; due_at: string | null; colour: string | null; owner_role_name: string };
const TaskList = ({ rows }: { rows: TaskRow[] }) => (
  <ul className="divide-y divide-slate-200">{rows.map((t) => <li key={t.id} className="flex flex-wrap items-baseline justify-between gap-x-4 py-2.5 text-base"><span className="min-w-0 flex-1"><span className="block break-words font-medium">{shortTitle(t.title)}</span><span className="text-slate-600">{t.owner_role_name}</span></span><DueText due={dueOf(t.due_at, t.colour)} /></li>)}</ul>);

const ORDER: Record<string, string> = { advised: 'Not planned yet', ordered: 'To be done', taken: 'Done, report awaited', reported: 'Report ready for the doctor', seen: 'Seen by the doctor', closed: 'Finished', declined: 'Not done', cancelled: 'Cancelled' };
async function Tests({ s, has, crm }: { s: Stay; has: Has; crm: Crm }) {
  const place = has.has('order.place'); const plan = has.has('stay.plan');
  const [{ data: os }, { data: cs }, { data: ks }, { data: ti }, { data: sp }, { data: dr }] = await Promise.all([
    crm.from('care_order').select('id, test_name, status, urgency, is_critical, started_at, doctor_note').eq('admission_id', s.id).is('deleted_at', null).order('started_at', { ascending: false }).limit(60),
    crm.from('cross_consult').select('id, reason, status, created_at, answered_at, answer_note, speciality:to_speciality_id(name), doctor:to_consultant_id(full_name), task:task_id(due_at)').eq('admission_id', s.id).neq('status', 'cancelled').is('deleted_at', null).order('created_at', { ascending: false }).limit(30),
    place ? crm.from('order_kind').select('code, name').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }), place ? crm.from('test_item').select('name, order_kind').eq('active', true).is('deleted_at', null).order('name').limit(500) : Promise.resolve({ data: [] }),
    plan ? crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name') : Promise.resolve({ data: [] }), plan ? crm.from('consultant').select('id, full_name, speciality_id').eq('centre_id', s.centre_id).eq('active', true).is('deleted_at', null).order('full_name') : Promise.resolve({ data: [] }),
  ]);
  const orders = (os ?? []) as { id: string; test_name: string; status: string; urgency: string; is_critical: boolean; started_at: string | null; doctor_note: string | null }[];
  const asked = (cs ?? []) as unknown as { id: string; reason: string; status: string; created_at: string; answered_at: string | null; answer_note: string | null; speciality: { name: string } | null; doctor: { full_name: string } | null; task: { due_at: string | null } | null }[];
  return (
    <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <section className="min-w-0 space-y-5">
        {place ? <details open={orders.length === 0} className={box}><summary className={summary}>Order a test</summary><div className="mt-4"><OrderForm key={orders.length} stay={s.id} kinds={((ks ?? []) as { code: string; name: string }[]).map((k) => ({ value: k.code, label: k.name }))} tests={((ti ?? []) as { name: string; order_kind: string }[]).map((t) => ({ name: t.name, kind: t.order_kind }))} /></div></details> : null}
        {orders.length === 0 ? <p className="text-base text-slate-600">No test ordered in this stay.</p> : (
          <ul className="divide-y divide-slate-200 border-y border-slate-200">{orders.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3"><span className="min-w-0 flex-1"><span className="block text-lg font-semibold" data-keep-words>{o.test_name}</span>
              <span className={`block text-base ${o.is_critical ? 'font-semibold text-red-700' : ''}`}><span>{ORDER[o.status] ?? o.status}</span>{o.is_critical ? <>, <span>critical</span></> : null}{o.urgency !== 'routine' && o.status === 'ordered' ? <span className="font-semibold text-amber-800">, <span>{o.urgency === 'stat' ? 'at once' : 'urgent'}</span></span> : null}{o.started_at ? <span className="text-slate-600" data-keep-words>, {dayWord(o.started_at)}, {clock(o.started_at)}</span> : null}</span>
              {o.doctor_note ? <span className="block text-base" data-keep-words>{o.doctor_note}</span> : null}</span>
              {has.has('order.manage') && o.status === 'ordered' ? <OneTap action={orderStep} fields={{ order_id: o.id, step: 'cancelled' }} kind="plain">Cancel it</OneTap> : null}</li>))}</ul>)}
      </section>
      <section id="opinions" className="min-w-0 scroll-mt-20 space-y-5">
        <h2 className="text-lg font-semibold">Opinion of another doctor</h2>
        {asked.length === 0 ? <p className="text-base text-slate-600">Nobody was asked in this stay.</p> : (
          <ul className="space-y-3">{asked.map((o) => (
            <li key={o.id} className={box}><p className="text-lg font-semibold" data-keep-words>{[o.doctor?.full_name, o.speciality?.name].filter(Boolean).join(', ')}</p><p className="text-base" data-keep-words>{o.reason}</p>
              {o.status === 'open' ? <p className="text-base"><DueText due={dueOf(o.task?.due_at)} /></p> : <p className="mt-2 whitespace-pre-line rounded-lg bg-teal-50 px-3 py-2 text-base" data-keep-words>{o.answer_note}</p>}
              {o.status === 'open' && plan ? <details className="mt-2"><summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-medium text-teal-800">Write the opinion</summary><AnswerOpinion stay={s.id} consult={o.id} /></details> : null}</li>))}</ul>)}
        {plan ? <details className={box}><summary className={summary}>Ask another doctor</summary><div className="mt-4"><OpinionForm key={asked.length} stay={s.id} specialities={((sp ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }))} doctors={((dr ?? []) as { id: string; full_name: string; speciality_id: string }[]).map((x) => ({ value: x.id, label: x.full_name, speciality: x.speciality_id }))} /></div></details> : null}
      </section>
    </div>
  );
}

const ABOUT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Something else' };
async function Needs({ s, has, crm }: { s: Stay; has: Has; crm: Crm }) {
  const can = has.has('stay.service');
  const [{ data: ty }, { data: rq }, { data: rd }, { data: cp }] = await Promise.all([
    can ? crm.from('service_request_type').select('code, name').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    crm.from('service_request').select('id, note, created_at, type:service_request_type_id(name)').eq('admission_id', s.id).eq('status', 'open').is('deleted_at', null).order('created_at'),
    crm.from('round_entry').select('id, done_at, rating_doctor, rating_nursing, rating_room, rating_food, rating_billing, comment').eq('admission_id', s.id).is('deleted_at', null).order('done_at', { ascending: false }).limit(1),
    crm.from('complaint').select('id, department, detail, created_at').eq('admission_id', s.id).eq('status', 'open').is('deleted_at', null).order('created_at'),
  ]);
  const requests = (rq ?? []) as unknown as { id: string; note: string | null; created_at: string; type: { name: string } | null }[]; const complaints = (cp ?? []) as { id: string; department: string; detail: string | null; created_at: string }[];
  const round = ((rd ?? []) as { id: string; done_at: string; rating_doctor: number; rating_nursing: number; rating_room: number; rating_food: number; rating_billing: number; comment: string | null }[])[0]; const today = round ? daysFrom(round.done_at) === 0 : false;
  return (
    <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
      <div className="min-w-0 space-y-8">
        <section id="requests" className="scroll-mt-20 space-y-4"><h2 className="text-lg font-semibold">What the patient asked for</h2>
          {requests.length === 0 ? <p className="text-base text-slate-600">Nothing is open.</p> : <ul className="divide-y divide-slate-200 border-y border-slate-200">{requests.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3"><span className="min-w-0 flex-1 text-base"><span className="block font-semibold">{q.type?.name}</span>{q.note ? <span className="block" data-keep-words>{q.note}</span> : null}<span className="text-slate-600" data-keep-words>{dayWord(q.created_at)}, {clock(q.created_at)}</span></span>{can ? <OneTap action={closeRequest} fields={{ admission_id: s.id, request_id: q.id }}>Done</OneTap> : null}</li>)}</ul>}
          {can ? <details className={box}><summary className={summary}>The patient needs something</summary><div className="mt-4"><RequestForm key={requests.length} stay={s.id} types={((ty ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }))} /></div></details> : null}</section>
        <section id="complaints" className="scroll-mt-20 space-y-4"><h2 className="text-lg font-semibold">Complaints</h2>
          {complaints.length === 0 ? <p className="text-base text-slate-600">Nothing is open.</p> : <ul className="space-y-3">{complaints.map((k) => <li key={k.id} className="rounded-lg border border-red-300 p-4"><p className="text-base"><span className="font-semibold">{ABOUT[k.department] ?? k.department}</span>{k.detail ? <span className="block" data-keep-words>{k.detail}</span> : null}<span className="text-slate-600" data-keep-words>{dayWord(k.created_at)}, {clock(k.created_at)}</span></p>{can ? <CloseComplaint stay={s.id} complaint={k.id} /> : null}</li>)}</ul>}
          {can ? <details className={box}><summary className={summary}>Write down a complaint</summary><div className="mt-4"><ComplaintForm key={complaints.length} stay={s.id} /></div></details> : null}</section>
      </div>
      <section id="round" className="min-w-0 scroll-mt-20 space-y-4"><h2 className="text-lg font-semibold">Bedside round</h2>
        {round ? <p className="text-base"><span data-keep-words>{dayWord(round.done_at)}, {clock(round.done_at)}</span>: {[['Doctor', round.rating_doctor], ['Nursing', round.rating_nursing], ['Room', round.rating_room], ['Food', round.rating_food], ['Bill explained', round.rating_billing]].map(([k, v], i) => <span key={k}>{i ? ', ' : ''}<span>{k}</span> <b className={Number(v) <= 3 ? 'text-red-700' : ''}>{v}</b></span>)}{round.comment ? <span className="block" data-keep-words>{round.comment}</span> : null}</p> : <p className="text-base text-slate-600">No round done yet.</p>}
        {can ? <details open={!today} className={box}><summary className={summary}>{today ? 'Do another round' : 'Do the round for today'}</summary><div className="mt-4"><RoundForm key={round?.id} stay={s.id} /></div></details> : null}</section>
    </div>
  );
}

function Family({ s, has }: { s: Stay; has: Has }) {
  const send = has.has('stay.service') || has.has('stay.plan') || has.has('admission.manage');
  return (
    <div className="mt-6 space-y-8">
      <FamilyCard stayId={s.id} canSend={send} home={false} />
      <VisitorCard stayId={s.id} canIssue={send || has.has('visitor.scan')} inHospital />
      <Quiet><Link href={`/inpatients/${s.id}/links`} className={quietLink}>QR code for the bedside</Link>{has.has('discharge.work') || has.has('followup.work') || has.has('stay.plan') || has.has('admission.manage') ? <Link href={`/home-care/new?person=${s.person_id}&stay=${s.id}`} className={quietLink}>Arrange care at home</Link> : null}</Quiet>
    </div>
  );
}
