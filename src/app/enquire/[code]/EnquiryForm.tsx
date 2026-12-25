'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { sendEnquiry, type EnquiryState } from './actions';

const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-14 w-full rounded-lg bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{pending ? 'Sending…' : 'Ask Health1 to call me'}</button>;
}

export function EnquiryForm({ code }: { code: string }) {
  const [state, action] = useFormState<EnquiryState, FormData>(sendEnquiry, {});
  if (state.done) {
    return <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-lg text-emerald-900">Thank you. Health1 will call you shortly.</p>;
  }
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="code" value={code} />
      <div aria-hidden className="hidden"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <label className="block">
        <span className="mb-1 block text-base font-medium">Your name</span>
        <input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="name" className={`${control} h-14`} />
      </label>
      <label className="block">
        <span className="mb-1 block text-base font-medium">Mobile number</span>
        <input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="tel" className={`${control} h-14`} />
      </label>
      <label className="block">
        <span className="mb-1 block text-base font-medium">How can we help? (optional)</span>
        <textarea name="concern" maxLength={500} rows={3} defaultValue={v.concern ?? ''} className={`${control} py-2`} />
      </label>
      <label className="flex items-start gap-3 text-base">
        <input type="checkbox" name="consent" required className="mt-1 h-6 w-6 shrink-0" />
        <span>Health1 may call or message me on this number about my enquiry.</span>
      </label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{state.error}</p> : null}
    </form>
  );
}
