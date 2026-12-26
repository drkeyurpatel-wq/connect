'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { confirmCall, preopCall, type CallState } from './call-actions';

function Btn({ value, label, main }: { value: string; label: string; main?: boolean }) {
  const { pending } = useFormStatus();
  return <button type="submit" name="outcome" value={value} disabled={pending} className={`min-h-12 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${main ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{label}</button>;
}
function Msg({ s }: { s: CallState }) {
  if (s.error) return <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>;
  if (s.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">{s.saved}</p>;
  return null;
}
const note = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';

export function ConfirmCallForm({ appointmentId }: { appointmentId: string }) {
  const [s, action] = useFormState<CallState, FormData>(confirmCall, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={appointmentId} />
      <input name="note" maxLength={300} placeholder="Note (optional)" aria-label="Note" className={note} />
      <div className="flex flex-wrap gap-2"><Btn value="confirmed" label="Confirmed, they will come" main /><Btn value="not_reached" label="Could not reach" /><Btn value="wants_change" label="Wants another time" /></div>
      <Msg s={s} />
    </form>
  );
}

export function PreopCallForm({ caseId }: { caseId: string }) {
  const [s, action] = useFormState<CallState, FormData>(preopCall, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="id" value={caseId} />
      <ul className="list-disc pl-5 text-sm text-slate-700">
        <li>Nothing to eat or drink from midnight, unless the doctor said otherwise</li>
        <li>Bring ID, insurance card, old reports and current medicines</li>
        <li>Deposit or insurance papers as told by the desk</li>
        <li>Time to come and where to report</li>
      </ul>
      <input name="note" maxLength={500} placeholder="Note (optional)" aria-label="Note" className={note} />
      <div className="flex flex-wrap gap-2"><Btn value="ready" label="Told everything, patient is ready" main /><Btn value="not_reached" label="Could not reach" /><Btn value="needs_change" label="Needs a change" /></div>
      <Msg s={s} />
    </form>
  );
}
