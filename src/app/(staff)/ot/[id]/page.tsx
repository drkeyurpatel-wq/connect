import { notFound } from 'next/navigation';
import { Check } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Quiet, quietLink } from '@/components/line/Group';
import { Back, Facts, HeadSlip } from '@/components/line/HeadSlip';
import { Go, Stub } from '@/components/line/Slip';
import { clock, dayWord } from '@/lib/due';
import { OT_STATUS, OUT_TO, otNextSteps } from '@/lib/ot';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { CaseDetails, ChangeCase, NextStep } from '../OtForms';

type Case = {
  id: string; centre_id: string; person_id: string; theatre_name: string; full_name: string; health1_id: string; admission_id: string | null; admission_case_id: string | null; consultant_name: string; anaesthetist: string | null; procedure_text: string; slot_start: string; slot_end: string; duration_minutes: number; slot_date: string; equipment: string | null;
  implant_ready: boolean | null; implant_needed: boolean | null; is_emergency: boolean; status: string; sent_for_at: string | null; in_at: string | null; anaesthesia_at: string | null; started_at: string | null; ended_at: string | null; out_at: string | null; out_to: string | null; delay_reason_name: string | null; cancel_reason_name: string | null; bed_code: string | null;
  readiness_percent: number | null; items_total: number | null; items_ok: number | null; is_late: boolean; late_minutes: number | null; is_training: boolean;
};
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One operation: the next step, the times, and what is not ready. */
export default async function OtCasePage({ params }: { params: { id: string } }) {
  const { permissions } = await requireStaff();
  if (!permissions.has('ot.view') || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm'); const canManage = permissions.has('ot.manage');
  const [{ data }, { data: rs }] = await Promise.all([
    crm.from('ot_board_live').select('*').eq('id', params.id).maybeSingle(), canManage ? crm.from('ot_reason').select('code, name').eq('active', true).is('deleted_at', null).order('display_order') : Promise.resolve({ data: [] }),
    crm.rpc('log_read', { p_table: 'ot_booking', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const c = data as Case | null;
  if (!c) notFound();
  const reasons = ((rs ?? []) as { code: string; name: string }[]).map((r) => ({ value: r.code, label: r.name })); const steps = c.status === 'ended' ? [{ step: 'out', label: 'Patient is out' }] : otNextSteps(c.status);
  const times: [string, string | null][] = [['Sent for', c.sent_for_at], ['In theatre', c.in_at], ['Anaesthesia started', c.anaesthesia_at], ['Operation started', c.started_at], ['Operation over', c.ended_at], ['Out of theatre', c.out_at]];
  const time = new Date(Date.parse(c.slot_start) + 330 * 60_000).toISOString().slice(11, 16); const before = c.status === 'booked' || c.status === 'sent_for'; const over = c.status === 'out' || c.status === 'cancelled';
  const implant = c.implant_needed === false ? 'no' : c.implant_ready ? 'ready' : c.implant_needed ? 'waiting' : ''; const missing = !c.anaesthetist || implant === '' || implant === 'waiting';

  return (
    <div>
      <Back href={`/ot?date=${c.slot_date}`}>Theatre</Back>
      <HeadSlip stub={<Stub ticket={null} icon="theatre" time={clock(c.slot_start)} tone={c.is_late ? 'late' : undefined} />} person={c.person_id} name={c.full_name} h1={c.health1_id} practice={c.is_training}>
        <p className="text-lg font-semibold" data-keep-words>{c.procedure_text}</p>
        <p className="text-base text-slate-600" data-keep-words>{[c.theatre_name, dayWord(c.slot_start), `${clock(c.slot_start)} - ${clock(c.slot_end)}`, c.bed_code].filter(Boolean).join(', ')}</p>
        <p className={`text-base font-semibold ${c.is_late ? 'text-red-700' : 'text-teal-800'}`}>{c.is_emergency ? <><span className="text-red-700">Emergency</span>, </> : null}<span>{OT_STATUS[c.status]}</span>{c.status === 'out' && c.out_to ? <>, <span>{OUT_TO[c.out_to]}</span></> : null}{c.is_late ? <>, <span>late</span></> : null}{c.cancel_reason_name ? <>: <span>{c.cancel_reason_name}</span></> : null}</p>
        {c.delay_reason_name ? <p className="text-base text-red-700"><span>Started late by</span> {c.late_minutes} min: <span>{c.delay_reason_name}</span></p> : null}
      </HeadSlip>
      <div className="mt-6 grid gap-x-10 gap-y-8 lg:grid-cols-2">
        <div className="min-w-0 space-y-8">
          {canManage && steps.length > 0 ? <section className="space-y-4 rounded-lg border-2 border-teal-700 p-4"><h2 className="text-lg font-semibold">What happens now?</h2><NextStep key={steps[0].step} id={c.id} step={steps[0].step} label={steps[0].label} reasons={steps[0].step === 'in_ot' && c.is_late ? reasons : undefined} />
            {steps.slice(1).map((s) => <details key={s.step}><summary className="inline-flex min-h-11 cursor-pointer items-center text-base font-medium text-teal-800"><span>Already further</span>:&nbsp;<span>{s.label}</span></summary><div className="mt-3"><NextStep id={c.id} step={s.step} label={s.label} plain reasons={s.step === 'in_ot' && c.is_late ? reasons : undefined} /></div></details>)}</section> : null}
          {canManage && c.status === 'cancelled' && (c.admission_id || c.admission_case_id) ? <section className="rounded-lg border-2 border-teal-700 p-4"><p className="mb-3 text-lg font-semibold">This operation was cancelled.</p><Go href={`/ot/new?patient=${c.admission_id ? `a:${c.admission_id}` : `c:${c.admission_case_id}`}`}>Book a new time</Go></section> : null}
          {canManage && !over ? <details id="details" open={missing} className="scroll-mt-20 rounded-lg border border-slate-300 p-4"><summary className="min-h-8 cursor-pointer text-lg font-semibold">Anaesthetist, implant, equipment</summary><div className="mt-4"><CaseDetails key={`${c.anaesthetist}-${implant}-${c.equipment}`} id={c.id} anaesthetist={c.anaesthetist ?? ''} equipment={c.equipment ?? ''} implant={implant} /></div></details> : null}
          {canManage && before ? <section><h2 className="mb-3 text-lg font-semibold">Does something change?</h2><ChangeCase key={c.slot_start} id={c.id} day={c.slot_date} time={time} minutes={c.duration_minutes} reasons={reasons} /></section> : null}
        </div>
        <div className="min-w-0 space-y-8">
          <ol>{times.map(([label, at]) => <li key={label} className="flex items-center gap-3 border-b border-slate-200 py-2.5 text-base"><span className={`grid h-6 w-6 shrink-0 place-items-center rounded-full ${at ? 'bg-teal-700 text-white' : 'border-2 border-slate-300'}`} aria-hidden>{at ? <Check className="h-4 w-4" strokeWidth={3} /> : null}</span><span className={at ? 'font-semibold' : 'text-slate-600'}>{label}</span><span className="ml-auto" data-keep-words>{at ? clock(at) : ''}</span></li>)}</ol>
          <Facts rows={[['Surgeon', c.consultant_name], ['Anaesthetist', c.anaesthetist], ['Special equipment', c.equipment], ['Implant', implant === 'no' ? <span>Not needed</span> : implant === 'ready' ? <span>Here</span> : implant === 'waiting' ? <span className="text-red-700">Not here yet</span> : over ? null : <span className="text-amber-800">Nobody has said yet</span>], ['Papers', c.items_total ? `${c.items_ok} / ${c.items_total}` : null]]} />
          <Quiet>{c.admission_case_id && c.items_total && (permissions.has('checklist.work') || permissions.has('case.view')) ? <Link href={`/cases/${c.admission_case_id}/checklist`} className={quietLink}>Papers for the admission</Link> : null}{c.admission_id && permissions.has('bed.view') ? <Link href={`/inpatients/${c.admission_id}`} className={quietLink}>Open the stay</Link> : null}</Quiet>
        </div>
      </div>
    </div>
  );
}
