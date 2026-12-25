'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { assignLead, closeLead, logCall, setCallback, type LeadState } from '../actions';

type Option = { value: string; label: string };
const field = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, busy, name, value, primary }: { label: string; busy?: string; name?: string; value?: string; primary?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" name={name} value={value} disabled={pending}
      className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${primary ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? busy ?? '…' : label}
    </button>
  );
}

function Result({ state }: { state: LeadState }) {
  if (state.error) return <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.notice) return <p className="mt-2 rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{state.notice}</p>;
  return null;
}

/** After a call: one tap for what happened. */
export function CallForm({ leadId }: { leadId: string }) {
  const [state, action] = useFormState<LeadState, FormData>(logCall, {});
  return (
    <form action={action}>
      <input type="hidden" name="lead_id" value={leadId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note about the call (optional)</span>
        <input name="note" maxLength={500} className={field} />
      </label>
      <p className="mb-2 mt-3 text-sm font-medium">What happened?</p>
      <div className="grid grid-cols-2 gap-2">
        <Go name="outcome" value="spoke" label="Spoke to them" primary />
        <Go name="outcome" value="no_answer" label="No answer" />
        <Go name="outcome" value="busy" label="Busy" />
        <Go name="outcome" value="switched_off" label="Switched off" />
        <Go name="outcome" value="wrong_number" label="Wrong number" />
      </div>
      <Result state={state} />
    </form>
  );
}

export function CallbackForm({ leadId, min }: { leadId: string; min: string }) {
  const [state, action] = useFormState<LeadState, FormData>(setCallback, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="lead_id" value={leadId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Call back on</span>
        <input type="datetime-local" name="at" required min={min} className={field} />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={300} className={field} />
      </label>
      <Go label="Save callback" busy="Saving…" />
      <Result state={state} />
    </form>
  );
}

export function CloseForm({ leadId, reasons }: { leadId: string; reasons: (Option & { needsDate: boolean })[] }) {
  const [state, action] = useFormState<LeadState, FormData>(closeLead, {});
  const anyDate = reasons.some((r) => r.needsDate);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="lead_id" value={leadId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Why is this lead being closed?</span>
        <select name="reason" required defaultValue="" className={field}>
          <option value="" disabled>Choose…</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}{r.needsDate ? ' (give a date)' : ''}</option>)}
        </select>
      </label>
      {anyDate ? (
        <label className="block">
          <span className="mb-1 block text-sm font-medium">If they will decide later: call again on</span>
          <input type="date" name="until" className={field} />
        </label>
      ) : null}
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={500} className={field} />
      </label>
      <Go label="Close enquiry" busy="Closing…" />
      <Result state={state} />
    </form>
  );
}

export function OwnerForm({ leadId, me, isMine, staff }: { leadId: string; me: string; isMine: boolean; staff: Option[] | null }) {
  const [state, action] = useFormState<LeadState, FormData>(assignLead, {});
  if (!staff) {
    if (isMine) return null;
    return (
      <form action={action}>
        <input type="hidden" name="lead_id" value={leadId} />
        <input type="hidden" name="staff_id" value={me} />
        <Go label="Take this lead" busy="Saving…" />
        <Result state={state} />
      </form>
    );
  }
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="lead_id" value={leadId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Give this lead to</span>
        <select name="staff_id" required defaultValue="" className={field}>
          <option value="" disabled>Choose…</option>
          {staff.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </label>
      <Go label="Change owner" busy="Saving…" />
      <Result state={state} />
    </form>
  );
}
