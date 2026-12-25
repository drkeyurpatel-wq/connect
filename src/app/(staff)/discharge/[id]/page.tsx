import { notFound } from 'next/navigation';
import { Check, Minus } from 'lucide-react';
import { AutoRefresh } from '@/components/shared/AutoRefresh';
import { Back, HeadSlip } from '@/components/line/HeadSlip';
import { OneTap } from '@/components/line/OneTap';
import { DueText, Go, Stub } from '@/components/line/Slip';
import { DISCHARGE_TYPE } from '@/lib/discharge';
import { clock, dayWord, dueOf, span } from '@/lib/due';
import { requireStaff } from '@/lib/staff';
import { createClient } from '@/lib/supabase/server';
import { patientLeft, setStep } from '../actions';
import { NotNeeded } from '../DischargeForms';

type Case = {
  id: string; centre_id: string; admission_id: string; person_id: string; full_name: string; health1_id: string; discharge_type: string; status: string; fit_at: string | null; left_at: string | null; target_minutes: number | null; consultant_name: string; bed_code: string | null; ward_name: string | null; elapsed_seconds: number | null;
  steps_total: number; steps_closed: number; is_training: boolean;
};
type Step = { id: string; code: string; name: string; target_minutes: number; after_code: string | null; status: string; started_at: string | null; done_at: string | null; note: string | null; owner: { code: string; name: string } | null };
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** One patient going home: every desk's step, whose turn it is, and "Patient has left" when all is done. */
export default async function DischargeCasePage({ params }: { params: { id: string } }) {
  const { role, permissions } = await requireStaff();
  if (!permissions.has('bed.view') || !uuid.test(params.id)) notFound();
  const crm = createClient().schema('crm');
  const [{ data }, { data: st }] = await Promise.all([
    crm.from('discharge_live').select('id, centre_id, admission_id, person_id, full_name, health1_id, discharge_type, status, fit_at, left_at, target_minutes, consultant_name, bed_code, ward_name, elapsed_seconds, steps_total, steps_closed, is_training').eq('id', params.id).maybeSingle(),
    crm.from('discharge_step').select('id, code, name, target_minutes, after_code, status, started_at, done_at, note, owner:owner_role_id(code, name)').eq('discharge_case_id', params.id).is('deleted_at', null).order('display_order'),
    crm.rpc('log_read', { p_table: 'discharge_case', p_row_id: params.id, p_person_id: null, p_centre_id: null }),
  ]);
  const c = data as Case | null;
  if (!c) notFound();
  const steps = (st ?? []) as unknown as Step[]; const canWork = permissions.has('discharge.work') && c.status === 'in_progress';
  const over = c.target_minutes !== null && (c.elapsed_seconds ?? 0) > c.target_minutes * 60; const done = steps.length > 0 && steps.every((s) => s.status !== 'pending');
  const nameOf = (code: string | null) => steps.find((s) => s.code === code)?.name ?? '';
  const mine = (s: Step) => s.owner?.code === role?.role_code;

  return (
    <div className="max-w-4xl">
      <AutoRefresh seconds={20} />
      <Back href="/discharge">Going home</Back>
      <HeadSlip stub={<Stub ticket={c.bed_code} icon="discharge" tone={over && c.status !== 'left' ? 'late' : undefined} />} person={c.person_id} name={c.full_name} h1={c.health1_id} practice={c.is_training}
        side={<p className="text-base"><span className={`block text-2xl font-bold ${over ? 'text-red-700' : ''}`}>{span((c.elapsed_seconds ?? 0) * 1000)}</span><span className="text-slate-600"><span>of</span> {span((c.target_minutes ?? 0) * 60_000)} <span>allowed</span></span></p>}>
        <p className="text-base text-slate-600" data-keep-words>{[c.consultant_name, c.ward_name].filter(Boolean).join(', ')}</p>
        <p className="text-base">{c.discharge_type !== 'routine' ? <><span className="font-semibold text-red-700">{DISCHARGE_TYPE[c.discharge_type]}</span>, </> : null}{c.fit_at ? <><span>fit since</span> <span data-keep-words>{dayWord(c.fit_at)}, {clock(c.fit_at)}</span></> : null}</p>
      </HeadSlip>
      {c.status === 'left' ? <p className="mt-5 rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold text-teal-900"><span>The patient left</span>{c.left_at ? <span data-keep-words> {dayWord(c.left_at)}, {clock(c.left_at)}</span> : null}. <span>The bed went for cleaning.</span></p>
        : canWork && done ? <div className="mt-5 rounded-lg border-2 border-teal-700 p-4"><p className="mb-3 text-lg font-semibold">Everything is done.</p><OneTap action={patientLeft} fields={{ case_id: c.id }} wide>Patient has left</OneTap></div> : null}
      <ul className="mt-6 divide-y divide-slate-200 border-y border-slate-200">{steps.map((s) => {
        const wait = s.status === 'pending' && !s.started_at; const due = s.status === 'pending' && s.started_at ? dueOf(new Date(Date.parse(s.started_at) + s.target_minutes * 60_000).toISOString()) : null;
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-x-4 gap-y-3 py-3.5">
            <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-full ${s.status === 'done' ? 'bg-teal-700 text-white' : s.status === 'skipped' ? 'bg-slate-200 text-slate-600' : due?.tone === 'late' ? 'border-2 border-red-700' : wait ? 'border-2 border-dashed border-slate-300' : 'border-2 border-teal-700'}`} aria-hidden>{s.status === 'done' ? <Check className="h-5 w-5" strokeWidth={3} /> : s.status === 'skipped' ? <Minus className="h-5 w-5" /> : null}</span>
            <span className="min-w-0 flex-1 basis-60"><span className={`block text-lg font-semibold ${s.status === 'pending' && !wait ? '' : 'text-slate-600'}`}>{s.name}</span>
              <span className="block text-base text-slate-600"><span>{s.owner?.name}</span>{s.status === 'done' && s.done_at ? <>, <span>done at</span> {clock(s.done_at)}</> : s.status === 'skipped' ? <>, <span>not needed</span>{s.note ? <span data-keep-words>: {s.note}</span> : null}</> : wait ? <>, <span>comes after</span> <span>{nameOf(s.after_code)}</span></> : null}</span>
              {due ? <DueText due={due} className="text-base" /> : null}</span>
            {canWork && s.status === 'pending' ? (
              <span className="flex flex-wrap items-start gap-2">
                {s.code === 'FEEDBACK' && permissions.has('survey.take') ? <Go href={`/surveys/new?admission=${c.admission_id}`} kind={mine(s) ? 'main' : 'plain'}>Take feedback</Go> : <OneTap action={setStep} fields={{ step_id: s.id, status: 'done' }} kind={mine(s) ? 'main' : 'plain'}>Done</OneTap>}
                <details className="text-base"><summary className="inline-flex min-h-12 cursor-pointer items-center px-1 font-medium text-teal-800">Not needed</summary><div className="mt-2 w-64"><NotNeeded step={s.id} /></div></details>
              </span>) : null}
          </li>);
      })}</ul>
    </div>
  );
}
