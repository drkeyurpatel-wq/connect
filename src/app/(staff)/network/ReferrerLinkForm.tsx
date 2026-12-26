'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { makeReferrerLink, type ReferrerLinkState } from './actions';

function Go({ label, name, value, tone }: { label: string; name?: string; value?: string; tone: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-300 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`h-12 w-full rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}

/** The referring doctor's own link: shown once with a QR code, or stopped. */
export function ReferrerLinkForm({ referrerId, live }: { referrerId: string; live: { created_at: string; last_used_at: string | null; uses: number } | null }) {
  const [state, action] = useFormState<ReferrerLinkState, FormData>(makeReferrerLink, {});
  const hasLive = !state.stopped && (live || state.url);
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="referrer_id" value={referrerId} />
      <Go tone="main" label={hasLive ? 'Make a new link (the old one stops working)' : 'Make the doctor’s link'} />
      {hasLive ? <Go tone="quiet" name="stop" value="yes" label="Stop the link" /> : null}
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.stopped ? <p role="status" className="rounded-lg bg-slate-100 px-3 py-2 text-sm">The link is stopped. The doctor can no longer open it.</p> : null}
      {state.url && state.qr ? (
        <div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4">
          <p className="text-sm font-medium text-emerald-900">Ready. This is shown only now: send it to the doctor on WhatsApp or print the code before leaving this page.</p>
          <div className="qr-box mx-auto mt-3 w-64 max-w-full rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <p className="mt-3 break-all rounded-lg bg-white p-2 text-sm">{state.url}</p>
        </div>
      ) : null}
    </form>
  );
}
