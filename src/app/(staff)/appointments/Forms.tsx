'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { bookAppointment, cancelAppointment, markNoShow, moveAppointment, type ApptState } from './actions';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Submit({ label, busy, tone = 'main' }: { label: string; busy: string; tone?: 'main' | 'quiet' | 'danger' }) {
  const { pending } = useFormStatus();
  const look = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-800' : 'border border-slate-400 bg-white';
  return (
    <button type="submit" disabled={pending} className={`h-12 w-full rounded-lg px-5 text-base font-semibold disabled:opacity-60 ${look}`}>
      {pending ? busy : label}
    </button>
  );
}

function Problem({ state }: { state: ApptState }) {
  return state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

/** Wraps the time buttons (drawn on the server) with the kind of visit, a note and the Book button. */
export function BookForm({ hidden, types, children }: {
  hidden: Record<string, string>; types: { value: string; label: string }[]; children: React.ReactNode;
}) {
  const [state, action] = useFormState<ApptState, FormData>(bookAppointment, {});
  return (
    <form action={action} className="space-y-4">
      {Object.entries(hidden).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      {children}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Kind of visit</span>
        <select name="type_code" defaultValue={types[0]?.value} required className={control}>
          {types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={300} autoComplete="off" className={control} />
      </label>
      <Problem state={state} />
      <Submit label="Book appointment" busy="Booking…" />
    </form>
  );
}

export function MoveForm({ appointmentId, children }: { appointmentId: string; children: React.ReactNode }) {
  const [state, action] = useFormState<ApptState, FormData>(moveAppointment, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="appointment_id" value={appointmentId} />
      {children}
      <Problem state={state} />
      <Submit label="Move to this time" busy="Moving…" />
    </form>
  );
}

export function CancelForm({ appointmentId, reasons }: { appointmentId: string; reasons: { value: string; label: string }[] }) {
  const [state, action] = useFormState<ApptState, FormData>(cancelAppointment, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="appointment_id" value={appointmentId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Reason</span>
        <select name="reason_code" required defaultValue="" className={control}>
          <option value="" disabled>Choose…</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={300} autoComplete="off" className={control} />
      </label>
      <Problem state={state} />
      <Submit label="Cancel appointment" busy="Cancelling…" tone="danger" />
    </form>
  );
}

export function NoShowForm({ appointmentId }: { appointmentId: string }) {
  const [state, action] = useFormState<ApptState, FormData>(markNoShow, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="appointment_id" value={appointmentId} />
      <p className="text-sm text-slate-600">The call centre will get a task to call the patient today.</p>
      <Problem state={state} />
      <Submit label="Patient did not come" busy="Saving…" tone="quiet" />
    </form>
  );
}
