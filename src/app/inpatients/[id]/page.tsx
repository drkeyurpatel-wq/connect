import { InsurancePanel } from '@/components/staff/InsurancePanel';
import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatDuration } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { ADMISSION_TYPE, PAYER_LABEL } from '@/lib/beds';
import { ageFrom, dayLine, type StayRow } from '@/lib/stay';
import { StaffShell } from '@/components/staff/StaffShell';
import { ORDER_STATUS, URGENCY } from '@/lib/orders';
import { addDays } from '@/lib/appointments';
import { FitForm, PlanDischargeForm } from '../../discharge/DischargeForms';
import { OrderForm, OrderStepButton } from '../../diagnostics/OrderForms';
import { FamilyCard } from './FamilyCard';
import { VisitorCard } from './VisitorCard';
import { ClearFlagButton, CloseComplaintForm, CloseRequestButton, ComplaintForm, PlanForm, RaiseFlagForm, RequestForm, RoundForm, CloseOpinionForm, OpinionForm } from '../StayForms';

type Stay = StayRow & {
  id: string; centre_id: string; person_id: string; full_name: string; health1_id: string; date_of_birth: string | null; gender: string | null;
  admission_case_id: string | null; consultant_name: string; speciality_name: string | null; admission_type: string; payer_type: string | null;
  admitted_at: string; current_bed_id: string | null; bed_code: string | null; ward_name: string | null; procedure_text: string | null;
  plan_text: string | null; plan_is_today: boolean | null; is_training: boolean;
};

/** One in-patient: today's plan, the expected discharge date, what is pending and the flags. */
export default async function StayPage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('bed.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('inpatient_live')
    .select('id, centre_id, person_id, full_name, health1_id, date_of_birth, gender, admission_case_id, consultant_name, speciality_name, admission_type, payer_type, admitted_at, current_bed_id, bed_code, ward_name, procedure_text, plan_text, plan_is_today, is_training, day_of_stay, expected_stay_days, expected_discharge_on, long_stay, no_discharge_date, no_plan_today, manual_flags')
    .eq('id', params.id).maybeSingle();
  const s = data as Stay | null;
  if (!s) notFound();
  await crm.rpc('log_read', { p_table: 'admission', p_row_id: s.id, p_person_id: s.person_id, p_centre_id: s.centre_id });
  const [plans, flags, types, tasks] = await Promise.all([
    crm.from('daily_plan').select('id, plan_date, plan_text, expected_discharge_on').eq('admission_id', s.id).is('deleted_at', null).order('plan_date', { ascending: false }).limit(30),
    crm.from('flag').select('id, note, raised_at, flag_type:flag_type_id(code, name, is_automatic)').eq('admission_id', s.id).is('cleared_at', null).is('deleted_at', null).order('raised_at'),
    crm.from('flag_type').select('code, name').eq('active', true).eq('is_automatic', false).is('deleted_at', null).order('display_order'),
    crm.from('task_live').select('id, title, colour, seconds_left').eq('person_id', s.person_id).eq('status', 'open').order('due_at', { nullsFirst: false }).limit(50),
  ]);
  const [reqTypes, reqs, rounds, complaintRows] = await Promise.all([
    crm.from('service_request_type').select('code, name').eq('active', true).is('deleted_at', null).order('display_order'),
    crm.from('service_request').select('id, note, created_at, type:service_request_type_id(name)').eq('admission_id', s.id).eq('status', 'open').is('deleted_at', null).order('created_at'),
    crm.from('round_entry').select('id, done_at, rating_doctor, rating_nursing, rating_room, rating_food, rating_billing, comment').eq('admission_id', s.id).is('deleted_at', null).order('done_at', { ascending: false }).limit(10),
    crm.from('complaint').select('id, department, detail, origin, created_at').eq('admission_id', s.id).eq('status', 'open').is('deleted_at', null).order('created_at'),
  ]);
  const typeOptions = ((reqTypes.data ?? []) as { code: string; name: string }[]).map((t) => ({ value: t.code, label: t.name }));
  const openRequests = (reqs.data ?? []) as unknown as { id: string; note: string | null; created_at: string; type: { name: string } | null }[];
  const roundRows = (rounds.data ?? []) as { id: string; done_at: string; rating_doctor: number; rating_nursing: number; rating_room: number; rating_food: number; rating_billing: number; comment: string | null }[];
  const openComplaints = (complaintRows.data ?? []) as { id: string; department: string; detail: string | null; origin: string; created_at: string }[];
  const [ccRows, spRows, docRows] = await Promise.all([
    crm.from('cross_consult').select('id, reason, status, created_at, answered_at, answer_note, speciality:to_speciality_id(name), doctor:to_consultant_id(full_name), task:task_id(due_at)').eq('admission_id', s.id).neq('status', 'cancelled').is('deleted_at', null).order('created_at', { ascending: false }).limit(30),
    crm.from('speciality').select('id, name').eq('active', true).is('deleted_at', null).order('name'),
    crm.from('consultant').select('id, full_name, speciality:speciality_id(name)').eq('centre_id', s.centre_id).eq('active', true).is('deleted_at', null).order('full_name'),
  ]);
  const opinions = (ccRows.data ?? []) as unknown as { id: string; reason: string; status: string; created_at: string; answered_at: string | null; answer_note: string | null; speciality: { name: string } | null; doctor: { full_name: string } | null; task: { due_at: string | null } | null }[];
  const openOpinions = opinions.filter((o) => o.status === 'open');
  const specialityOptions = ((spRows.data ?? []) as { id: string; name: string }[]).map((x) => ({ value: x.id, label: x.name }));
  const doctorOptions = ((docRows.data ?? []) as unknown as { id: string; full_name: string; speciality: { name: string } | null }[]).map((x) => ({ value: x.id, label: x.full_name, speciality: x.speciality?.name ?? '' }));
  const canService = permissions.has('stay.service');
  const { data: dc } = await crm.from('discharge_case').select('id, status, planned_on').eq('admission_id', s.id).is('deleted_at', null).maybeSingle();
  const discharge = dc as { id: string; status: string; planned_on: string | null } | null;
  const canMark = permissions.has('discharge.mark');
  const { data: orderRows } = permissions.has('order.view')
    ? await crm.from('order_live').select('id, order_kind, test_name, urgency, status, ordered_at, is_critical, seconds_left').eq('admission_id', s.id).neq('status', 'cancelled').order('ordered_at', { ascending: false }).limit(50)
    : { data: [] };
  const orders = (orderRows ?? []) as { id: string; order_kind: string; test_name: string; urgency: string; status: string; ordered_at: string; is_critical: boolean; seconds_left: number | null }[];
  const openOrders = orders.filter((o) => o.status !== 'reported').length;
  const roundToday = roundRows[0] && formatDateIST(roundRows[0].done_at) === formatDateIST(new Date().toISOString());
  const DEPT: Record<string, string> = { doctor: 'Doctor', nursing: 'Nursing', room: 'Room', food: 'Food', billing: 'Billing', other: 'Other' };
  const planRows = (plans.data ?? []) as { id: string; plan_date: string; plan_text: string; expected_discharge_on: string | null }[];
  const open = (flags.data ?? []) as unknown as { id: string; note: string | null; raised_at: string; flag_type: { code: string; name: string; is_automatic: boolean } | null }[];
  const openCodes = new Set(open.map((f) => f.flag_type?.code));
  const flagOptions = ((types.data ?? []) as { code: string; name: string }[]).filter((t) => !openCodes.has(t.code)).map((t) => ({ value: t.code, label: t.name }));
  const pending = (tasks.data ?? []) as { id: string; title: string; colour: string; seconds_left: number | null }[];
  const canPlan = permissions.has('stay.plan');
  const canFlag = permissions.has('stay.flag');
  const today = todayIST();
  const facts = [ageFrom(s.date_of_birth), s.gender ? s.gender[0].toUpperCase() + s.gender.slice(1) : null, s.payer_type ? PAYER_LABEL[s.payer_type] ?? s.payer_type : null, ADMISSION_TYPE[s.admission_type]].filter(Boolean);
  const auto = [s.long_stay ? 'Stay longer than expected' : null, s.no_discharge_date ? 'No expected discharge date' : null, s.no_plan_today ? 'No plan entered today' : null].filter(Boolean) as string[];

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/inpatients" className="text-sm font-medium text-brand">‹ In-patients</Link>
      <section className="mt-2 card p-4">
        <h1 className="break-words page-title">{s.full_name}{s.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 align-middle text-xs font-medium">Practice</span> : null}</h1>
        <p className="text-sm text-slate-700">{s.health1_id}{facts.length ? ` · ${facts.join(' · ')}` : ''}</p>
        <p className="mt-1 text-sm text-slate-700">Bed {s.bed_code ?? '—'}{s.ward_name ? ` · ${s.ward_name}` : ''} · {s.consultant_name}{s.speciality_name ? ` (${s.speciality_name})` : ''}</p>
        {s.procedure_text ? <p className="text-sm text-slate-700">{s.procedure_text}</p> : null}
        <p className={`mt-1 text-base ${s.long_stay ? 'font-semibold text-red-800' : 'font-medium'}`}>{dayLine(s)} · in bed since {formatDateTimeIST(s.admitted_at)}</p>
        <p className="text-sm text-slate-700">Expected discharge: {s.expected_discharge_on ? formatDateIST(s.expected_discharge_on) : 'not entered yet'}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/people/${s.person_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Patient screen</Link>
          {s.current_bed_id ? <Link href={`/beds/${s.current_bed_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Bed</Link> : null}
          {(permissions.has('checklist.work') || permissions.has('case.view')) && s.admission_case_id ? <Link href={`/cases/${s.admission_case_id}/checklist`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Paperwork list</Link> : null}
        </div>
      </section>

      <section className="mt-4 card p-4">
        <h2 className="mb-3 text-base font-semibold">Today’s plan</h2>
        {canPlan ? <PlanForm admissionId={s.id} plan={s.plan_is_today ? s.plan_text ?? '' : ''} expectedOn={s.expected_discharge_on && s.expected_discharge_on >= today ? s.expected_discharge_on : ''} minDate={today} />
          : <p className="break-words text-base">{s.plan_is_today && s.plan_text ? s.plan_text : <span className="text-slate-600">No plan entered today.</span>}</p>}
      </section>

      <section className="mt-4 card p-4">
        <h2 className="text-base font-semibold">Flags</h2>
        {auto.length + open.length === 0 ? <p className="mt-2 text-sm text-slate-600">No flags.</p> : (
          <ul className="mt-2 space-y-2">
            {auto.map((f) => <li key={f} className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-900">{f}</li>)}
            {open.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-lg bg-red-50 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-red-900"><span className="font-medium">{f.flag_type?.name}</span>{f.note ? <span className="break-words"> · {f.note}</span> : null}<span className="block text-xs text-red-800">Since {formatDateTimeIST(f.raised_at)}</span></span>
                {canFlag && f.flag_type && !f.flag_type.is_automatic ? <ClearFlagButton admissionId={s.id} code={f.flag_type.code} /> : null}
              </li>
            ))}
          </ul>
        )}
        {canFlag && flagOptions.length > 0 ? (
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Raise a flag</summary>
            <div className="mt-2"><RaiseFlagForm key={open.length} admissionId={s.id} flags={flagOptions} /></div>
          </details>
        ) : null}
      </section>

      <section id="discharge" className="mt-4 scroll-mt-4 card p-4">
        <h2 className="text-base font-semibold">Discharge</h2>
        {discharge && discharge.status !== 'planned' ? (
          <Link href={`/discharge/${discharge.id}`} className="mt-2 flex min-h-12 items-center justify-center rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg">Discharge in progress: open the steps</Link>
        ) : (
          <>
            <p className="mt-1 text-sm text-slate-700">{discharge?.planned_on ? `Planned for ${formatDateIST(discharge.planned_on)}.` : 'Not planned yet.'}</p>
            {canMark ? (
              <div className="mt-3 space-y-4">
                <PlanDischargeForm admissionId={s.id} today={today} tomorrow={addDays(today, 1)} current={discharge?.planned_on ?? ''} />
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Mark fit for discharge now</summary>
                  <div className="mt-2"><FitForm admissionId={s.id} /></div>
                </details>
              </div>
            ) : null}
          </>
        )}
      </section>

      {permissions.has('order.view') ? (
        <section id="tests" className="mt-4 scroll-mt-4 card p-4">
          <h2 className="text-base font-semibold">Tests ({openOrders} waiting)</h2>
          {orders.length > 0 ? (
            <ul className="mt-2 space-y-2">
              {orders.map((o) => {
                const late = o.seconds_left !== null && o.seconds_left < 0;
                return (
                  <li key={o.id} className={`rounded-lg px-3 py-2 ${o.is_critical ? 'bg-red-50' : o.status === 'reported' ? 'bg-slate-50' : 'bg-amber-50'}`}>
                    <p className="text-sm"><span className="font-medium">{o.test_name}</span> · {o.order_kind === 'lab' ? 'Lab' : 'Radiology'}{o.urgency !== 'routine' ? ` · ${URGENCY[o.urgency]}` : ''}</p>
                    <p className={`text-xs ${late || o.is_critical ? 'font-semibold text-red-800' : 'text-slate-600'}`}>{ORDER_STATUS[o.order_kind][o.status]}{o.is_critical ? ' · critical result' : ''} · ordered {formatDateTimeIST(o.ordered_at)}
                      {o.seconds_left === null ? '' : o.seconds_left >= 0 ? ` · ${formatDuration(o.seconds_left)} left` : ` · ${formatDuration(-o.seconds_left)} late`}</p>
                    {permissions.has('order.manage') && (o.status === 'ordered' || o.status === 'collected') ? <div className="mt-2 sm:w-56"><OrderStepButton orderId={o.id} step="cancelled" label="Cancel this order" tone="quiet" /></div> : null}
                  </li>
                );
              })}
            </ul>
          ) : null}
          {permissions.has('order.place') ? (
            <details className="mt-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Order a test</summary>
              <div className="mt-2"><OrderForm key={orders.length} admissionId={s.id} /></div>
            </details>
          ) : null}
        </section>
      ) : null}

      <section id="requests" className="mt-4 scroll-mt-4 card p-4">
        <h2 className="text-base font-semibold">Requests ({openRequests.length} open)</h2>
        <Link href={`/inpatients/${s.id}/links`} className="mt-2 inline-flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Bedside QR code and feedback link</Link>
        {openRequests.length > 0 ? (
          <ul className="mt-2 space-y-2">
            {openRequests.map((q) => (
              <li key={q.id} className="flex items-center gap-3 rounded-lg bg-amber-50 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm"><span className="font-medium">{q.type?.name}</span>{q.note ? <span className="break-words"> · {q.note}</span> : null}<span className="block text-xs text-slate-600">Raised {formatDateTimeIST(q.created_at)}</span></span>
                {canService ? <CloseRequestButton admissionId={s.id} requestId={q.id} /> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canService ? (
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Raise a request</summary>
            <div className="mt-2"><RequestForm key={openRequests.length} admissionId={s.id} types={typeOptions} /></div>
          </details>
        ) : null}
      </section>

      <section id="round" className="mt-4 scroll-mt-4 card p-4">
        <h2 className="text-base font-semibold">Bedside round</h2>
        {roundRows[0] ? (
          <p className="mt-1 text-sm text-slate-700">Last round {formatDateTimeIST(roundRows[0].done_at)}: doctor {roundRows[0].rating_doctor}, nursing {roundRows[0].rating_nursing}, room {roundRows[0].rating_room}, food {roundRows[0].rating_food}, billing {roundRows[0].rating_billing}{roundRows[0].comment ? ` · “${roundRows[0].comment}”` : ''}</p>
        ) : <p className="mt-1 text-sm text-slate-600">No round done yet.</p>}
        {canService ? (
          roundToday ? (
            <details className="mt-3">
              <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Today’s round is done. Do another</summary>
              <div className="mt-2"><RoundForm key={roundRows.length} admissionId={s.id} /></div>
            </details>
          ) : <div className="mt-3"><RoundForm key={roundRows.length} admissionId={s.id} /></div>
        ) : null}
      </section>

      <section id="opinions" className="mt-4 scroll-mt-4 card p-4">
        <h2 className="text-base font-semibold">Opinions from other specialities ({openOpinions.length} waiting)</h2>
        {opinions.length > 0 ? (
          <ul className="mt-2 space-y-3">
            {opinions.map((o) => {
              const late = o.status === 'open' && o.task?.due_at ? new Date(o.task.due_at).getTime() < Date.now() : false;
              return (
                <li key={o.id} className={`rounded-lg px-3 py-2 ${o.status === 'open' ? (late ? 'bg-red-50' : 'bg-amber-50') : 'bg-slate-50'}`}>
                  <p className="text-sm"><span className="font-medium">{o.speciality?.name ?? 'Speciality'}</span>{o.doctor ? ` · ${o.doctor.full_name}` : ''}<span className="break-words"> · {o.reason}</span></p>
                  <p className="text-xs text-slate-700">Asked {formatDateTimeIST(o.created_at)}{o.status === 'open' ? (late ? ' · past the 4 hours allowed' : ' · waiting') : o.answered_at ? ` · answered ${formatDateTimeIST(o.answered_at)}` : ''}</p>
                  {o.status === 'answered' && o.answer_note ? <p className="mt-1 whitespace-pre-line break-words text-sm">{o.answer_note}</p> : null}
                  {o.status === 'open' && canPlan ? <CloseOpinionForm admissionId={s.id} consultId={o.id} /> : null}
                </li>
              );
            })}
          </ul>
        ) : null}
        {canPlan ? (
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Ask for an opinion</summary>
            <div className="mt-2"><OpinionForm key={opinions.length} admissionId={s.id} specialities={specialityOptions} doctors={doctorOptions} /></div>
          </details>
        ) : null}
      </section>

      <div className="mt-4"><FamilyCard stayId={s.id} canSend={permissions.has('stay.service') || permissions.has('stay.plan') || permissions.has('admission.manage')} home={false} /></div>
      {permissions.has('discharge.work') || permissions.has('followup.work') || permissions.has('stay.plan') || permissions.has('admission.manage') ? <div className="mt-4"><Link href={`/home-care/new?person=${s.person_id}&stay=${s.id}`} className="inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Arrange home care after going home</Link></div> : null}
      <div className="mt-4"><VisitorCard stayId={s.id} canIssue={permissions.has('visitor.scan') || permissions.has('stay.service') || permissions.has('stay.plan') || permissions.has('admission.manage')} inHospital /></div>

      {permissions.has('cashless.view') ? (
        <div className="mt-4"><InsurancePanel stayId={s.id} caseId={s.admission_case_id ?? undefined} payerType={s.payer_type} canManage={permissions.has('cashless.manage')} /></div>
      ) : null}

      <section id="complaints" className="mt-4 scroll-mt-4 card p-4">
        <h2 className="text-base font-semibold">Complaints ({openComplaints.length} open)</h2>
        {openComplaints.length > 0 ? (
          <ul className="mt-2 space-y-3">
            {openComplaints.map((k) => (
              <li key={k.id} className="rounded-lg bg-red-50 px-3 py-2">
                <p className="text-sm text-red-900"><span className="font-medium">{DEPT[k.department]}</span>{k.detail ? <span className="break-words"> · {k.detail}</span> : null}</p>
                <p className="text-xs text-red-800">Opened {formatDateTimeIST(k.created_at)}{k.origin === 'round' ? ' from the bedside round' : ''}</p>
                {canService ? <CloseComplaintForm admissionId={s.id} complaintId={k.id} /> : null}
              </li>
            ))}
          </ul>
        ) : null}
        {canService ? (
          <details className="mt-3">
            <summary className="flex min-h-11 cursor-pointer items-center text-sm font-semibold text-brand">Open a complaint</summary>
            <div className="mt-2"><ComplaintForm key={openComplaints.length} admissionId={s.id} /></div>
          </details>
        ) : null}
      </section>

      <section className="mt-4">
        <h2 className="text-base font-semibold">Pending for this patient ({pending.length})</h2>
        {pending.length === 0 ? <p className="mt-2 card p-4 text-sm text-slate-600">Nothing is pending.</p> : (
          <ul className="mt-2 space-y-1">
            {pending.map((t) => (
              <li key={t.id} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm">
                <span className={`h-3 w-3 shrink-0 rounded-full ${t.colour === 'red' ? 'bg-red-500' : t.colour === 'amber' ? 'bg-amber-500' : 'bg-emerald-500'}`} aria-hidden />
                <span className="min-w-0 flex-1 break-words">{t.title}</span>
                <span className={`shrink-0 ${t.colour === 'red' ? 'font-semibold text-red-800' : 'text-slate-600'}`}>
                  {t.seconds_left === null ? '' : t.seconds_left >= 0 ? `${formatDuration(t.seconds_left)} left` : `${formatDuration(-t.seconds_left)} late`}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {planRows.length > 0 ? (
        <section className="mt-5">
          <h2 className="text-base font-semibold">Plans so far</h2>
          <ul className="mt-2 space-y-1 text-sm">
            {planRows.map((p) => (
              <li key={p.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2">
                <span className="font-medium">{formatDateIST(p.plan_date)}</span><span className="break-words text-slate-700"> · {p.plan_text}</span>
                {p.expected_discharge_on ? <span className="block text-xs text-slate-600">Expected discharge then: {formatDateIST(p.expected_discharge_on)}</span> : null}
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </StaffShell>
  );
}
