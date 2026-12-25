import Link from '@/components/shared/Link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatDateTimeIST } from '@/lib/format';
import { eventDetail, eventLabel } from '@/lib/event-labels';
import { addDays, readDay, slotsFor, STATUS_LABEL, todayIST } from '@/lib/appointments';
import { StaffShell } from '@/components/staff/StaffShell';
import { CancelForm, MoveForm, NoShowForm } from '../Forms';
import { SlotPicker } from '../SlotPicker';
import { TeleconsultForm } from '../TeleconsultForm';
import { ConfirmCallForm } from '../CallForms';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NOTICE: Record<string, string> = {
  booked: 'Appointment booked. A confirmation is queued for the patient.', moved: 'Appointment moved to the new time.',
  cancelled: 'Appointment cancelled.', no_show: 'Marked as did not come. The call centre has a task to call the patient.',
};

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="card p-4">
      <h2 className="text-base font-semibold">{title}</h2>
      <div className="mt-3">{children}</div>
    </section>
  );
}

/** One appointment: who, with whom, when, and the three things staff do with it. */
export default async function AppointmentPage({ params, searchParams }: { params: { id: string }; searchParams: { notice?: string; date?: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('appointment_live').select('*').eq('id', params.id).maybeSingle();
  if (!data) notFound();
  const a = data as {
    id: string; centre_id: string; centre_name: string; person_id: string; full_name: string; health1_id: string; mobile_masked: string | null;
    lead_id: string | null; consultant_id: string; consultant_name: string; speciality_name: string | null; type_name: string;
    slot_start: string; status: string; note: string | null; cancel_reason_name: string | null; cancel_note: string | null;
    rescheduled_count: number; is_training: boolean; created_at: string;
  };
  const canChange = permissions.has('appointment.manage') && a.status === 'booked';
  const started = new Date(a.slot_start).getTime() <= Date.now();
  const today = todayIST();
  const picked = readDay(searchParams.date ?? new Date(new Date(a.slot_start).getTime() + 5.5 * 3600_000).toISOString().slice(0, 10));
  const day = picked < today ? today : picked;

  const [events, reasons, slots] = await Promise.all([
    crm.rpc('timeline', { p_subject_type: 'appointment', p_subject_id: a.id, p_limit: 50 }),
    canChange ? crm.from('lost_reason').select('code, name').eq('applies_to', 'appointment').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    canChange ? slotsFor(a.consultant_id, a.centre_id, day) : Promise.resolve([]),
    crm.rpc('log_read', { p_table: 'appointment', p_row_id: a.id, p_person_id: a.person_id, p_centre_id: a.centre_id }),
  ]);
  const { data: typeRow } = await crm.from('appointment').select('appointment_type:appointment_type_id(code)').eq('id', a.id).maybeSingle();
  const typeCode = ((typeRow as { appointment_type: { code: string } | null } | null)?.appointment_type?.code) ?? '';
  const isVideo = typeCode === 'TELECONSULT' || typeCode === 'SECOND_OPINION';
  const { data: tele } = isVideo ? await crm.from('teleconsult').select('created_at, patient_joined_at').eq('appointment_id', a.id).is('deleted_at', null).maybeSingle() : { data: null };
  const t = tele as { created_at: string; patient_joined_at: string | null } | null;
  const { data: conf } = await crm.from('appointment').select('confirmed_at').eq('id', a.id).maybeSingle();
  const confirmedAt = (conf as { confirmed_at: string | null } | null)?.confirmed_at ?? null;
  const timeline = (events.data ?? []) as { id: string; name: string; occurred_at: string; payload: Record<string, unknown> }[];
  const others = slots.filter((s) => s.slot_start !== a.slot_start);
  const free = others.filter((s) => s.booked < s.capacity).length;

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href="/appointments" className="text-sm font-medium text-brand">‹ Appointments</Link>
      {searchParams.notice && NOTICE[searchParams.notice] ? (
        <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{NOTICE[searchParams.notice]}</p>
      ) : null}

      <section className="mt-2 card p-4">
        <div className="flex flex-wrap items-baseline gap-x-3">
          <h1 className="break-words page-title">{a.full_name}</h1>
          <span className="text-base text-slate-600">{a.health1_id}</span>
          <span className="rounded-lg bg-slate-100 px-2 py-1 text-sm font-semibold">{STATUS_LABEL[a.status] ?? a.status}</span>
          {a.is_training ? <span className="rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}
        </div>
        <p className="mt-1 text-lg font-medium">{formatDateTimeIST(a.slot_start)}</p>
        <p className="mt-1 text-base">{a.consultant_name}{a.speciality_name ? ` · ${a.speciality_name}` : ''} · {a.centre_name}</p>
        <p className="mt-1 text-sm text-slate-700">
          {a.type_name} · Mobile {a.mobile_masked ?? 'not on record'}{a.rescheduled_count > 0 ? ` · moved ${a.rescheduled_count} ${a.rescheduled_count === 1 ? 'time' : 'times'}` : ''}
        </p>
        {a.note ? <p className="mt-1 text-sm text-slate-700">Note: {a.note}</p> : null}
        {a.status === 'cancelled' ? <p className="mt-1 text-sm text-slate-700">Reason: {a.cancel_reason_name ?? 'not given'}{a.cancel_note ? ` · ${a.cancel_note}` : ''}</p> : null}
        <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          <Link href={`/people/${a.person_id}`} className="font-medium text-brand">Open patient screen</Link>
          {a.lead_id ? <Link href={`/leads/${a.lead_id}`} className="font-medium text-brand">Open lead</Link> : null}
        </p>
      </section>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {canChange ? (
            <Card title="Move to another time">
              <form className="flex flex-wrap items-end gap-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium">Day</span>
                  <input type="date" name="date" defaultValue={day} min={today} className="h-12 rounded-lg border border-slate-300 bg-white px-3 text-base" />
                </label>
                <button type="submit" className="h-12 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold">Show times</button>
                <Link href={`/appointments/${a.id}?date=${addDays(day, 1)}`} className="flex h-12 items-center rounded-lg border border-slate-300 px-4 text-sm font-medium">Next day ›</Link>
              </form>
              <p className="mt-3 text-sm font-medium">{a.consultant_name} · {formatDateIST(`${day}T12:00:00+05:30`)}</p>
              {free === 0 ? <p className="mt-2 text-sm text-slate-600">No other free time on this day. Try the next day.</p> : (
                <div className="mt-2"><MoveForm appointmentId={a.id}><SlotPicker slots={others} /></MoveForm></div>
              )}
            </Card>
          ) : null}
          <Card title="What has happened">
            <ol className="space-y-3">
              {timeline.map((e) => {
                const detail = eventDetail(e.name, e.payload ?? {});
                return (
                  <li key={e.id} className="border-l-2 border-slate-200 pl-3">
                    <div className="text-sm font-medium">{eventLabel(e.name)}{detail ? <span className="font-normal text-slate-600"> · {detail}</span> : null}</div>
                    <div className="text-xs text-slate-500">{formatDateTimeIST(e.occurred_at)}</div>
                  </li>
                );
              })}
            </ol>
          </Card>
        </div>
        {a.status === 'booked' && (canChange || confirmedAt || permissions.has('lead.work')) ? (
          <div className="lg:col-span-2">
            <Card title="Confirm call">
              {confirmedAt ? <p className="text-sm text-emerald-800">Confirmed with the patient on {formatDateTimeIST(confirmedAt)}.</p>
                : (permissions.has('appointment.manage') || permissions.has('lead.work')) ? <ConfirmCallForm appointmentId={a.id} /> : <p className="text-sm text-slate-600">Not confirmed yet.</p>}
            </Card>
          </div>
        ) : null}
        {isVideo && (canChange || t) ? (
          <div className="lg:col-span-2">
            <Card title="Video call">
              <p className="mb-3 text-sm text-slate-700">{t ? `The patient's link was made ${formatDateTimeIST(t.created_at)}. ${t.patient_joined_at ? `The patient joined at ${formatDateTimeIST(t.patient_joined_at)}.` : 'The patient has not joined yet.'}` : 'No call link yet. Ask the doctor for the call link, paste it here and send the patient their link.'}</p>
              {canChange ? <TeleconsultForm appointmentId={a.id} hasLink={!!t} /> : null}
            </Card>
          </div>
        ) : null}
        {canChange ? (
          <div className="space-y-4">
            {started ? <Card title="Patient did not come"><NoShowForm appointmentId={a.id} /></Card> : null}
            <Card title="Cancel">
              <CancelForm appointmentId={a.id} reasons={((reasons.data ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name }))} />
            </Card>
          </div>
        ) : null}
      </div>
    </StaffShell>
  );
}
