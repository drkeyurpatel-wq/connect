'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { bookDate, closeLost, decideDiscount, logContact, requestDiscount, saveAdvice, shareEstimate, takeCase, type CaseState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';
const PAYERS: Option[] = [
  { value: 'cash', label: 'Self-pay' }, { value: 'insurance', label: 'Insurance' }, { value: 'corporate', label: 'Corporate' },
  { value: 'pmjay', label: 'PMJAY' }, { value: 'other_scheme', label: 'Other scheme' },
];

function Go({ label, busy, tone = 'main', name, value }: { label: string; busy?: string; tone?: 'main' | 'quiet' | 'danger'; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  const look = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-800' : 'border border-slate-400 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${look}`}>{pending ? busy ?? '…' : label}</button>;
}

function Result({ state }: { state: CaseState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p>;
  if (state.notice) return <p className="rounded-lg bg-teal-50 px-3 py-2 text-sm text-teal-900">{state.notice}</p>;
  return null;
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}

export function AdviceForm({ caseId, v, procedures }: { caseId: string; v: Record<string, string>; procedures: Option[] }) {
  const [state, action] = useFormState<CaseState, FormData>(saveAdvice, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      {procedures.length > 0 ? (
        <Field label="Procedure from the list (optional)">
          <select name="procedure_id" defaultValue={v.procedure_id ?? ''} className={control}>
            <option value="">Not on the list</option>
            {procedures.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
      ) : <input type="hidden" hidden name="procedure_id" value="" />}
      <Field label="What was advised"><input name="procedure_text" maxLength={200} defaultValue={v.procedure_text ?? ''} autoComplete="off" className={control} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="How urgent">
          <select name="urgency" defaultValue={v.urgency ?? 'planned'} className={control}>
            <option value="planned">Planned</option><option value="urgent">Urgent, within days</option><option value="emergency">Emergency</option>
          </select>
        </Field>
        <Field label="Expected stay, in days"><input name="expected_stay_days" inputMode="numeric" pattern="[0-9]{0,3}" defaultValue={v.expected_stay_days ?? ''} className={control} /></Field>
        <Field label="Room type"><input name="room_type" maxLength={60} defaultValue={v.room_type ?? ''} autoComplete="off" className={control} /></Field>
        <Field label="Who pays">
          <select name="payer_type" defaultValue={v.payer_type ?? ''} className={control}>
            <option value="">Not known yet</option>
            {PAYERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label="Implant or special items (optional)"><input name="special_items" maxLength={300} defaultValue={v.special_items ?? ''} autoComplete="off" className={control} /></Field>
      <Result state={state} />
      <Go label="Save advice" busy="Saving…" tone="quiet" />
    </form>
  );
}

/** Estimate lines typed in rupees. The total is shown as the lines are typed; the server adds it up again. */
export function EstimateForm({ caseId, start, roomType, payerType, hasEarlier }: {
  caseId: string; start: { label: string; amount: string }[]; roomType: string; payerType: string; hasEarlier: boolean;
}) {
  const [state, action] = useFormState<CaseState, FormData>(shareEstimate, {});
  const [lines, setLines] = useState(start.length ? start : [{ label: '', amount: '' }]);
  const total = lines.reduce((sum, l) => sum + (Number(l.amount.replace(/[₹,\s]/g, '')) || 0), 0);
  const set = (i: number, key: 'label' | 'amount', value: string) => setLines(lines.map((l, n) => (n === i ? { ...l, [key]: value } : l)));
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="Kind">
          <select name="kind" defaultValue="itemised" className={control}><option value="itemised">Itemised</option><option value="package">Package</option></select>
        </Field>
        <Field label="Room type"><input name="room_type" maxLength={60} defaultValue={roomType} autoComplete="off" className={control} /></Field>
        <Field label="Who pays">
          <select name="payer_type" defaultValue={payerType} className={control}>
            <option value="">Not known yet</option>
            {PAYERS.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}
          </select>
        </Field>
      </div>
      <div className="space-y-2">
        {lines.map((l, i) => (
          <div key={i} className="flex gap-2">
            <input name="line_label" aria-label={`Line ${i + 1} name`} placeholder="For example Procedure, Stay, Implant" value={l.label} onChange={(e) => set(i, 'label', e.target.value)} maxLength={120} autoComplete="off" className={`${control} min-w-0 flex-1`} />
            <input name="line_amount" aria-label={`Line ${i + 1} amount in rupees`} placeholder="₹" inputMode="decimal" value={l.amount} onChange={(e) => set(i, 'amount', e.target.value)} autoComplete="off" className={`${control} w-32 shrink-0 text-right`} />
          </div>
        ))}
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => setLines([...lines, { label: '', amount: '' }])} className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-medium">Add a line</button>
          {lines.length > 1 ? <button type="button" onClick={() => setLines(lines.slice(0, -1))} className="h-11 rounded-lg border border-slate-400 bg-white px-4 text-sm font-medium">Remove last line</button> : null}
          <span className="ml-auto text-base font-semibold">Total ₹{total.toLocaleString('en-IN')}</span>
        </div>
      </div>
      <Field label={hasEarlier ? 'Note (needed if this is more than 10% above the last estimate)' : 'Note (optional)'}>
        <input name="note" maxLength={500} autoComplete="off" className={control} />
      </Field>
      <Result state={state} />
      <Go label={hasEarlier ? 'Save new estimate' : 'Share estimate'} busy="Saving…" />
    </form>
  );
}

export function ContactForm({ caseId }: { caseId: string }) {
  const [state, action] = useFormState<CaseState, FormData>(logContact, {});
  return (
    <form action={action} key={state.stamp ?? 0} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Field label="What did the patient or family say?"><textarea name="note" rows={2} maxLength={1000} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-brand" /></Field>
      <Field label="Where do they stand?">
        <select name="decision" defaultValue="" className={control}>
          <option value="">Nothing new</option><option value="thinking">Thinking about it</option><option value="comparing">Comparing with another hospital</option><option value="declined">Said no</option>
        </select>
      </Field>
      <Result state={state} />
      <div className="flex flex-wrap gap-2">
        <Go name="kind" value="follow_up" label="Save follow-up call" busy="Saving…" />
        <Go name="kind" value="counselling" label="Save counselling" busy="Saving…" tone="quiet" />
        <Go name="kind" value="consultant_callback" label="Doctor called them" busy="Saving…" tone="quiet" />
      </div>
    </form>
  );
}

export function DateForm({ caseId, current, min }: { caseId: string; current: string; min: string }) {
  const [state, action] = useFormState<CaseState, FormData>(bookDate, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Field label="Admission date"><input type="date" name="admit_on" required min={min} defaultValue={current} className={control} /></Field>
      <Result state={state} />
      <Go label={current ? 'Change date' : 'Book admission date'} busy="Saving…" tone={current ? 'quiet' : 'main'} />
    </form>
  );
}

export function LostForm({ caseId, reasons }: { caseId: string; reasons: Option[] }) {
  const [state, action] = useFormState<CaseState, FormData>(closeLost, {});
  const [reason, setReason] = useState('');
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Field label="Why is the patient not coming?">
        <select name="reason_code" required value={reason} onChange={(e) => setReason(e.target.value)} className={control}>
          <option value="" disabled>Choose…</option>
          {reasons.map((r) => <option key={r.value} value={r.value}>{r.label}</option>)}
        </select>
      </Field>
      {reason === 'CASE_OTHER_HOSPITAL' ? (
        <>
          <Field label="Which hospital?"><input name="lost_to" required maxLength={120} autoComplete="off" className={control} /></Field>
          <Field label="Their price in rupees, if known"><input name="quoted" inputMode="decimal" autoComplete="off" className={control} /></Field>
        </>
      ) : null}
      <Field label="Note (optional)"><input name="note" maxLength={500} autoComplete="off" className={control} /></Field>
      <Result state={state} />
      <Go label="Close this case" busy="Closing…" tone="danger" />
    </form>
  );
}

export function TakeForm({ caseId, me }: { caseId: string; me: string }) {
  const [state, action] = useFormState<CaseState, FormData>(takeCase, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="staff_id" value={me} />
      <Result state={state} />
      <Go label="Take this case" busy="Taking…" tone="quiet" />
    </form>
  );
}

export function DiscountRequestForm({ caseId }: { caseId: string }) {
  const [state, action] = useFormState<CaseState, FormData>(requestDiscount, {});
  return (
    <form action={action} key={state.stamp ?? 0} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} />
      <Field label="Discount asked for, in rupees"><input name="amount" required inputMode="decimal" autoComplete="off" className={control} /></Field>
      <Field label="Why"><input name="reason" required maxLength={500} autoComplete="off" className={control} /></Field>
      <Result state={state} />
      <Go label="Ask the unit head" busy="Sending…" tone="quiet" />
    </form>
  );
}

export function DiscountDecideForm({ caseId, requestId, asked }: { caseId: string; requestId: string; asked: string }) {
  const [state, action] = useFormState<CaseState, FormData>(decideDiscount, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="request_id" value={requestId} />
      <Field label={`Amount to approve in rupees (asked: ${asked}). Leave empty to approve all of it.`}><input name="approved" inputMode="decimal" autoComplete="off" className={control} /></Field>
      <Field label="Note (needed when refusing)"><input name="note" maxLength={500} autoComplete="off" className={control} /></Field>
      <Result state={state} />
      <div className="flex flex-wrap gap-2">
        <Go name="decision" value="approve" label="Approve" busy="Saving…" />
        <Go name="decision" value="refuse" label="Refuse" busy="Saving…" tone="danger" />
      </div>
    </form>
  );
}
