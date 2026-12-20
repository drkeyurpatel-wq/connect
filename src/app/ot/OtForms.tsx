'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { bookCase, cancelCase, caseStep, moveCase, type OtState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`min-h-12 w-full rounded-lg px-4 py-2 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? '…' : label}
    </button>
  );
}
function Problem({ state }: { state: OtState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}

/** One tap of the case clock. When the case is starting late, the reason is asked with the tap. */
export function StepForm({ bookingId, step, label, tone, reasons }: { bookingId: string; step: string; label: string; tone: 'main' | 'quiet'; reasons?: Option[] }) {
  const [state, action] = useFormState<OtState, FormData>(caseStep, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" name="booking_id" value={bookingId} />
      <input type="hidden" name="step" value={step} />
      {reasons ? (
        <Field label="This case is starting late. Why?">
          <select name="reason_code" required defaultValue="" className={control}>
            <option value="" disabled>Pick the reason</option>
            {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
          </select>
        </Field>
      ) : null}
      <Go label={label} tone={tone} />
      <Problem state={state} />
    </form>
  );
}

export function OutForm({ bookingId }: { bookingId: string }) {
  const [state, action] = useFormState<OtState, FormData>(caseStep, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="booking_id" value={bookingId} />
      <input type="hidden" name="step" value="out" />
      <fieldset>
        <legend className="mb-2 text-sm font-medium">Where is the patient going?</legend>
        <div className="grid grid-cols-3 gap-2">
          {[['recovery', 'Recovery'], ['icu', 'ICU'], ['ward', 'Ward']].map(([value, label]) => (
            <label key={value} className="relative block cursor-pointer">
              <input type="radio" name="out_to" value={value} required className="peer sr-only" />
              <span className="flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-2 text-base peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <Go label="Patient out of theatre" />
      <Problem state={state} />
    </form>
  );
}

export function CancelForm({ bookingId, reasons }: { bookingId: string; reasons: Option[] }) {
  const [state, action] = useFormState<OtState, FormData>(cancelCase, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="booking_id" value={bookingId} />
      <Field label="Why is the case cancelled?">
        <select name="reason_code" required defaultValue="" className={control}>
          <option value="" disabled>Pick the reason</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </Field>
      <Go label="Cancel this case" tone="quiet" />
      <Problem state={state} />
    </form>
  );
}

export function MoveForm({ bookingId, date, time, minutes, minDate }: { bookingId: string; date: string; time: string; minutes: number; minDate: string }) {
  const [state, action] = useFormState<OtState, FormData>(moveCase, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="booking_id" value={bookingId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day"><input type="date" name="date" required min={minDate} defaultValue={date} className={control} /></Field>
        <Field label="Start time"><input type="time" name="time" required defaultValue={time} className={control} /></Field>
      </div>
      <Field label="Length in minutes"><input type="number" name="duration_minutes" required min={10} max={720} step={5} defaultValue={minutes} inputMode="numeric" className={control} /></Field>
      <Go label="Move the case" tone="quiet" />
      <Problem state={state} />
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Case moved.</p> : null}
    </form>
  );
}

export function BookForm({ patients, theatres, today, preset }: { patients: Option[]; theatres: Option[]; today: string; preset: string }) {
  const [state, action] = useFormState<OtState, FormData>(bookCase, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <Field label="Patient">
        <select name="patient" required defaultValue={v.patient ?? preset} className={control}>
          <option value="" disabled>Pick the patient</option>
          {patients.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
        </select>
      </Field>
      <Field label="Procedure"><input name="procedure_text" required minLength={2} maxLength={200} defaultValue={v.procedure_text ?? ''} className={control} /></Field>
      <Field label="Theatre or cath lab">
        <select name="theatre_id" required defaultValue={v.theatre_id ?? ''} className={control}>
          <option value="" disabled>Pick one</option>
          {theatres.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Day"><input type="date" name="date" required min={today} defaultValue={v.date ?? today} className={control} /></Field>
        <Field label="Start time"><input type="time" name="time" required defaultValue={v.time ?? ''} className={control} /></Field>
      </div>
      <Field label="Length in minutes"><input type="number" name="duration_minutes" required min={10} max={720} step={5} defaultValue={v.duration_minutes ?? '60'} inputMode="numeric" className={control} /></Field>
      <Field label="Anaesthetist (optional)"><input name="anaesthetist" maxLength={120} defaultValue={v.anaesthetist ?? ''} className={control} /></Field>
      <Field label="Special equipment (optional)"><input name="equipment" maxLength={200} defaultValue={v.equipment ?? ''} placeholder="Robot, C-arm, microscope" className={control} /></Field>
      <Field label="Implant or special items">
        <select name="implant" defaultValue={v.implant ?? ''} className={control}>
          <option value="">Not needed</option><option value="yes">Needed and confirmed with stores</option><option value="no">Needed, not confirmed yet</option>
        </select>
      </Field>
      <label className="flex min-h-11 items-center gap-3 text-sm">
        <input type="checkbox" name="is_emergency" className="h-5 w-5" /> Emergency case (book even if the theatre or surgeon already has a case)
      </label>
      <Go label="Book the slot" />
      <Problem state={state} />
    </form>
  );
}
