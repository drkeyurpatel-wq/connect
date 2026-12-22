'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { issuePass, stopPass, type PassState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`min-h-11 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white'}`}>{pending ? '…' : label}</button>;
}

export function IssuePassForm({ stayId, hasAttendant }: { stayId: string; hasAttendant: boolean }) {
  const [s, action] = useFormState<PassState, FormData>(issuePass, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="stay" value={stayId} />
      <fieldset className="flex flex-wrap gap-4"><legend className="sr-only">Kind of pass</legend>
        <label className="flex min-h-11 items-center gap-2 text-base"><input type="radio" name="kind" value="visitor" defaultChecked className="h-5 w-5" /> Visitor (today only, visiting hours)</label>
        <label className="flex min-h-11 items-center gap-2 text-base"><input type="radio" name="kind" value="attendant" className="h-5 w-5" /> Attendant (stays, any time){hasAttendant ? ' — replaces the old one' : ''}</label>
      </fieldset>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="block text-sm font-medium">Name<input name="name" required minLength={2} maxLength={80} className={field} /></label>
        <label className="block text-sm font-medium">Mobile (optional)<input name="mobile" inputMode="numeric" maxLength={14} className={field} /></label>
        <label className="block text-sm font-medium">Relation (optional)<input name="relation" maxLength={40} className={field} /></label>
      </div>
      <Go label="Make the pass" />
      {s.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p> : null}
      {s.url && s.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Pass for {s.name}. Shown only now: send the link on WhatsApp or let them photograph the QR code. Pass code <span className="font-mono text-base font-bold">{s.code}</span></p>
          <div className="mx-auto mt-3 w-60 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: s.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{s.url}</p>
        </div>
      ) : null}
    </form>
  );
}

export function StopPassButton({ stayId, passId }: { stayId: string; passId: string }) {
  const [s, action] = useFormState<PassState, FormData>(stopPass, {});
  return (
    <form action={action} className="inline">
      <input type="hidden" name="stay" value={stayId} /><input type="hidden" name="pass" value={passId} />
      <button type="submit" className="min-h-11 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium">Stop pass</button>
      {s.error ? <span role="alert" className="ml-2 text-sm text-red-800">{s.error}</span> : null}
    </form>
  );
}
