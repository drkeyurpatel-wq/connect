import Link from 'next/link';
import { notFound } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { requireStaff } from '@/lib/staff';
import { formatDateIST, formatTimeIST } from '@/lib/format';
import { todayIST } from '@/lib/appointments';
import { OT_STATUS, OUT_TO, otNextSteps } from '@/lib/ot';
import { StaffShell } from '@/components/staff/StaffShell';
import { CancelForm, MoveForm, OutForm, StepForm } from '../OtForms';

type Case = {
  id: string; centre_id: string; person_id: string; theatre_name: string; full_name: string; health1_id: string; admission_id: string | null; admission_case_id: string | null;
  consultant_name: string; anaesthetist: string | null; procedure_text: string; slot_start: string; slot_end: string; duration_minutes: number; slot_date: string;
  equipment: string | null; implant_ready: boolean | null; is_emergency: boolean; status: string; sent_for_at: string | null; in_at: string | null; anaesthesia_at: string | null;
  started_at: string | null; ended_at: string | null; out_at: string | null; out_to: string | null; delay_reason_name: string | null; cancel_reason_name: string | null;
  bed_code: string | null; readiness_percent: number | null; items_total: number | null; items_ok: number | null; is_late: boolean; late_minutes: number | null; is_training: boolean;
};

/** One theatre or cath lab case: the clock, with the one next tap. */
export default async function OtCasePage({ params }: { params: { id: string } }) {
  const { profile, role, permissions } = await requireStaff();
  if (!permissions.has('ot.view')) notFound();
  const crm = createClient().schema('crm');
  const { data } = await crm.from('ot_board_live').select('*').eq('id', params.id).maybeSingle();
  const c = data as Case | null;
  if (!c) notFound();
  await crm.rpc('log_read', { p_table: 'ot_booking', p_row_id: c.id, p_person_id: c.person_id, p_centre_id: c.centre_id });
  const canManage = permissions.has('ot.manage');
  const { data: reasonRows } = await crm.from('ot_reason').select('code, name').eq('active', true).is('deleted_at', null).order('display_order');
  const reasons = ((reasonRows ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name }));
  const steps = otNextSteps(c.status);
  const beforeTheatre = c.status === 'booked' || c.status === 'sent_for';
  const clock: [string, string | null][] = [['Sent for', c.sent_for_at], ['In theatre', c.in_at], ['Anaesthesia started', c.anaesthesia_at], ['Procedure started', c.started_at], ['Procedure over', c.ended_at], ['Out of theatre', c.out_at]];
  const istTime = new Date(new Date(c.slot_start).getTime() + 5.5 * 3600_000).toISOString().slice(11, 16);

  return (
    <StaffShell profile={profile} activeRole={role}>
      <Link href={`/ot?date=${c.slot_date}`} className="text-sm font-medium text-brand">‹ Theatre and cath lab</Link>
      <section className={`mt-2 rounded-xl border p-4 ${c.is_late ? 'border-red-300 bg-red-50' : 'border-slate-200 bg-white'}`}>
        <h1 className="break-words text-xl font-semibold">{c.procedure_text}</h1>
        <p className="text-base">{c.theatre_name} · {formatDateIST(c.slot_start)} · {formatTimeIST(c.slot_start)} to {formatTimeIST(c.slot_end)}</p>
        <p className={`mt-1 text-base font-semibold ${c.is_late ? 'text-red-800' : ''}`}>{OT_STATUS[c.status]}{c.is_late ? ' · late' : ''}{c.status === 'out' && c.out_to ? ` · to ${OUT_TO[c.out_to]}` : ''}
          {c.is_emergency ? <span className="ml-2 rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-900">Emergency</span> : null}
          {c.is_training ? <span className="ml-2 rounded bg-slate-200 px-2 py-0.5 text-xs font-medium">Practice</span> : null}</p>
        {c.cancel_reason_name ? <p className="text-sm">Cancelled: {c.cancel_reason_name}</p> : null}
        {c.delay_reason_name ? <p className="text-sm text-red-800">Started {c.late_minutes} min late: {c.delay_reason_name}</p> : null}
        <p className="mt-2 break-words text-sm text-slate-700"><Link href={`/people/${c.person_id}`} className="font-medium text-brand">{c.full_name}</Link> · {c.health1_id} · {c.bed_code ? `bed ${c.bed_code}` : 'not admitted yet'}</p>
        <p className="break-words text-sm text-slate-700">Surgeon {c.consultant_name}{c.anaesthetist ? ` · anaesthetist ${c.anaesthetist}` : ''}</p>
        <p className="break-words text-sm text-slate-700">{c.equipment ? `Equipment: ${c.equipment} · ` : ''}Implant: {c.implant_ready === null ? 'not needed' : c.implant_ready ? 'confirmed' : 'not confirmed yet'}</p>
        {c.admission_case_id && c.items_total ? <Link href={`/cases/${c.admission_case_id}/checklist`} className="mt-2 inline-flex h-11 items-center rounded-lg border border-slate-300 bg-white px-4 text-sm font-medium">Paperwork {c.items_ok} of {c.items_total} ready ({c.readiness_percent}%)</Link> : null}
      </section>

      {canManage && steps.length > 0 ? (
        <section className="mt-4 space-y-3 rounded-xl border border-slate-200 bg-white p-4">
          <h2 className="text-base font-semibold">Next step</h2>
          {steps.map((s) => <StepForm key={s.step} bookingId={c.id} step={s.step} label={s.label} tone={s.tone} reasons={s.step === 'in_ot' && c.is_late ? reasons : undefined} />)}
        </section>
      ) : null}
      {canManage && c.status === 'ended' ? <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4"><OutForm bookingId={c.id} /></section> : null}

      <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
        <h2 className="text-base font-semibold">Case clock</h2>
        <ol className="mt-2 space-y-1 text-sm">
          {clock.map(([label, at]) => (
            <li key={label} className="flex justify-between gap-3 border-b border-slate-100 py-1 last:border-0">
              <span className={at ? 'font-medium' : 'text-slate-500'}>{label}</span><span className={at ? '' : 'text-slate-400'}>{at ? formatTimeIST(at) : '—'}</span>
            </li>
          ))}
        </ol>
      </section>

      {canManage && beforeTheatre ? (
        <>
          <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">Move to another time</summary>
            <div className="mt-3"><MoveForm bookingId={c.id} date={c.slot_date} time={istTime} minutes={c.duration_minutes} minDate={todayIST()} /></div>
          </details>
          <details className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
            <summary className="flex min-h-11 cursor-pointer items-center text-base font-semibold">Cancel this case</summary>
            <div className="mt-3"><CancelForm bookingId={c.id} reasons={reasons} /></div>
          </details>
        </>
      ) : null}
    </StaffShell>
  );
}
