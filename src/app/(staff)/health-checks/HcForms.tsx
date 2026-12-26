'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { hcSteps } from '@/lib/healthcheck';
import { bookHealthCheck, stepHealthCheck, type HcState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Go({ label, tone = 'main', name, value }: { label: string; tone?: 'main' | 'quiet' | 'danger'; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`min-h-11 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}
function Err({ s }: { s: HcState }) { return s.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p> : null; }

export function BookHcForm({ personId, plans, accounts, today }: { personId: string; plans: { id: string; label: string }[]; accounts: { id: string; name: string }[]; today: string }) {
  const [s, action] = useFormState<HcState, FormData>(bookHealthCheck, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person_id" value={personId} />
      <fieldset className="space-y-1"><legend className="text-sm font-medium">Plan</legend>
        {plans.map((p, i) => <label key={p.id} className="flex min-h-11 items-center gap-3 text-base"><input type="radio" name="plan_id" value={p.id} defaultChecked={i === 0} required className="h-5 w-5" /> {p.label}</label>)}
      </fieldset>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Day<input name="booked_for" type="date" required min={today} defaultValue={today} className={field} /></label>
        <label className="block text-sm font-medium">Come at<input name="arrive_at" type="time" required defaultValue="08:00" className={field} /></label>
      </div>
      {accounts.length ? <label className="block text-sm font-medium">Paid by a company (optional)<select name="corporate_account_id" defaultValue="" className={field}><option value="">No, the patient pays</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label> : <input type="hidden" hidden name="corporate_account_id" value="" />}
      <label className="block text-sm font-medium">Note (optional)<input name="note" maxLength={300} className={field} /></label>
      <Go label="Book the health check" /><Err s={s} />
    </form>
  );
}

export function HcStepButtons({ id, status, canConfirm }: { id: string; status: string; canConfirm?: boolean }) {
  const [s, action] = useFormState<HcState, FormData>(stepHealthCheck, {});
  const steps = [...(canConfirm && status === 'booked' ? [{ step: 'confirm', label: 'Confirmed on the phone' }] : []), ...hcSteps(status)];
  if (!steps.length) return null;
  return (
    <form action={action}>
      <input type="hidden" hidden name="id" value={id} />
      <div className="flex flex-wrap gap-2">{steps.map((x, i) => <Go key={x.step} name="step" value={x.step} label={x.label} tone={i === 0 ? 'main' : 'quiet'} />)}</div>
      <Err s={s} />
    </form>
  );
}

export function CancelHcForm({ id }: { id: string }) {
  const [s, action] = useFormState<HcState, FormData>(stepHealthCheck, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="id" value={id} /><input type="hidden" hidden name="step" value="cancel" />
      <label className="block text-sm font-medium">Why is it cancelled?<input name="note" required maxLength={300} className={field} /></label>
      <Go label="Cancel the health check" tone="danger" /><Err s={s} />
    </form>
  );
}
