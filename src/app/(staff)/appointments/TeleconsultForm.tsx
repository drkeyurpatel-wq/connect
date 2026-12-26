'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { setTeleconsult, type TeleState } from './tele-actions';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}

/** Paste the doctor's call link; get the patient's join link once, to send on WhatsApp. */
export function TeleconsultForm({ appointmentId, hasLink }: { appointmentId: string; hasLink: boolean }) {
  const [state, action] = useFormState<TeleState, FormData>(setTeleconsult, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="appointment" value={appointmentId} />
      <label className="block text-sm font-medium">The doctor&apos;s call link (Google Meet, Zoom, WhatsApp video…)
        <input name="video" required inputMode="url" maxLength={500} placeholder="https://meet.google.com/…" className="mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base" />
      </label>
      <Go label={hasLink ? 'Change the link (the patient’s old link stops)' : 'Save and make the patient’s link'} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready. Shown only now: send it to the patient on WhatsApp. It opens the call from 15 minutes before the time.</p>
          <div className="qr-box mx-auto mt-3 w-60 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
