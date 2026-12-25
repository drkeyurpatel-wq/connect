'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { orderStep, placeOrder, type OrderState } from './actions';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main', wide }: { label: string; tone?: 'main' | 'quiet' | 'alert'; wide?: boolean }) {
  const { pending } = useFormStatus();
  const look = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'alert' ? 'border border-red-400 bg-red-50 text-red-900' : 'border border-slate-400 bg-white';
  return <button type="submit" disabled={pending} className={`min-h-12 rounded-lg px-4 py-2 text-base font-semibold disabled:opacity-60 ${wide ? 'w-full' : ''} ${look}`}>{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: OrderState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function OrderStepButton({ orderId, step, label, tone, critical }: { orderId: string; step: string; label: string; tone?: 'main' | 'quiet' | 'alert'; critical?: boolean }) {
  const [state, action] = useFormState<OrderState, FormData>(orderStep, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="order_id" value={orderId} />
      <input type="hidden" hidden name="step" value={step} />
      {critical ? <input type="hidden" hidden name="critical" value="yes" /> : null}
      <Go label={label} tone={tone} wide />
      <Problem state={state} />
    </form>
  );
}

export function OrderForm({ admissionId }: { admissionId: string }) {
  const [state, action] = useFormState<OrderState, FormData>(placeOrder, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="admission_id" value={admissionId} />
      <div className="grid grid-cols-2 gap-2">
        {[['lab', 'Lab test'], ['radiology', 'Radiology']].map(([value, label]) => (
          <label key={value} className="relative block cursor-pointer">
            <input type="radio" name="order_kind" value={value} required className="peer sr-only" />
            <span className="flex min-h-12 items-center justify-center rounded-lg border border-slate-300 bg-white px-3 text-base peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{label}</span>
          </label>
        ))}
      </div>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">Test</span>
        <input name="test_name" required minLength={2} maxLength={120} className={control} placeholder="For example: CBC, CT abdomen" />
      </label>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">How urgent?</span>
        <select name="urgency" defaultValue="routine" className={control}>
          <option value="routine">Routine</option><option value="urgent">Urgent</option><option value="stat">At once (stat)</option>
        </select>
      </label>
      <Go label="Order test" wide />
      <Problem state={state} />
    </form>
  );
}
