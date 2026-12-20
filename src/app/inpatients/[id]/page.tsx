import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST, formatDuration } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { ADMISSION_TYPE, PAYER_LABEL } from '@/lib/beds';
import { ageFrom, dayLine, type StayRow } from '@/lib/stay';
import { StaffShell } from '@/components/staff/StaffShell';
import { ClearFlagButton, PlanForm, RaiseFlagForm } from '../StayForms';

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
    crm.from('flag').select('id, note, raised_at, flag_type:flag_type_id(code, name)').eq('admission_id', s.id).is('cleared_at', null).is('deleted_at', null).order('raised_at'),
    crm.from('flag_type').select('code, name').eq('active', true).eq('is_automatic', false).is('deleted_at', null).order('display_order'),
    crm.from('task_live').select('id, title, colour, seconds_left').eq('person_id', s.person_id).eq('status', 'open').order('due_at', { nullsFirst: false }).limit(50),
  ]);
  const planRows = (plans.data ?? []) as { id: string; plan_date: string; plan_text: string; expected_discharge_on: string | null }[];
  const open = (flags.data ?? []) as unknown as { id: string; note: string | null; raised_at: string; flag_type: { code: string; name: string } | null }[];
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
      <section className="mt-2 rounded-xl border border-slate-200 bg-white p-4">
        <h1 className="break-words text-xl font-semibold">{s.full_name}{s.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 align-middle text-xs font-medium">Practice</span> : null}</h1>
        <p className="text-sm text-slate-700">{s.health1_id}{facts.length ? ` · ${facts.join(' · ')}` : ''}</p>
        <p className="mt-1 text-sm text-slate-700">Bed {s.bed_code ?? '—'}{s.ward_name ? ` · ${s.ward_name}` : ''} · {s.consultant_name}{s.speciality_name ? ` (${s.speciality_name})` : ''}</p>
        {s.procedure_text ? <p className="text-sm text-slate-700">{s.procedure_text}</p> : null}
        <p className={`mt-1 text-base ${s.long_stay ? 'font-semibold text-red-800' : 'font-medium'}`}>{dayLine(s)} · in bed since {formatDateTimeIST(s.admitted_at)}</p>
        <p className="text-sm text-slate-700">Expected discharge: {s.expected_discharge_on ? formatDateIST(s.expected_discharge_on) : 'not entered yet'}</p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href={`/people/${s.person_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Patient screen</Link>
          {s.current_bed_id ? <Link href={`/beds/${s.current_bed_id}`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Bed</Link> : null}
          {s.admission_case_id ? <Link href={`/cases/${s.admission_case_id}/checklist`} className="flex h-11 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Paperwork list</Link> : null}
        </div>
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="mb-3 text-base font-semibold">Today’s plan</h2>
        {canPlan ? <PlanForm admissionId={s.id} plan={s.plan_is_today ? s.plan_text ?? '' : ''} expectedOn={s.expected_discharge_on && s.expected_discharge_on >= today ? s.expected_discharge_on : ''} minDate={today} />
          : <p className="break-words text-base">{s.plan_is_today && s.plan_text ? s.plan_text : <span className="text-slate-600">No plan entered today.</span>}</p>}
      </section>

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Flags</h2>
        {auto.length + open.length === 0 ? <p className="mt-2 text-sm text-slate-600">No flags.</p> : (
          <ul className="mt-2 space-y-2">
            {auto.map((f) => <li key={f} className="rounded-lg bg-red-50 px-3 py-2 text-sm font-medium text-red-900">{f}</li>)}
            {open.map((f) => (
              <li key={f.id} className="flex items-center gap-3 rounded-lg bg-red-50 px-3 py-2">
                <span className="min-w-0 flex-1 text-sm text-red-900"><span className="font-medium">{f.flag_type?.name}</span>{f.note ? <span className="break-words"> · {f.note}</span> : null}<span className="block text-xs text-red-800">Since {formatDateTimeIST(f.raised_at)}</span></span>
                {canFlag && f.flag_type ? <ClearFlagButton admissionId={s.id} code={f.flag_type.code} /> : null}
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

      <section className="mt-4">
        <h2 className="text-base font-semibold">Pending for this patient ({pending.length})</h2>
        {pending.length === 0 ? <p className="mt-2 rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-600">Nothing is pending.</p> : (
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
