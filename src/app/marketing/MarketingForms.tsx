'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { addCampaign, addSpend, type MarketingState } from './actions';

type Option = { value: string; label: string };
const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}

export function CampaignForm({ sources, centres }: { sources: Option[]; centres: Option[] }) {
  const [state, action] = useFormState<MarketingState, FormData>(addCampaign, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <Field label="Name"><input name="name" required minLength={3} maxLength={120} defaultValue={v.name ?? ''} placeholder="For example: SG Highway hoarding, December" className={control} /></Field>
      <Field label="Kind">
        <select name="kind" defaultValue={v.kind ?? 'hoarding'} className={control}>
          <option value="hoarding">Hoarding or banner</option><option value="print">Newspaper or print</option><option value="radio">Radio</option>
          <option value="camp">Camp</option><option value="sponsorship">Sponsorship</option><option value="online">Online</option><option value="other">Other</option>
        </select>
      </Field>
      <Field label="Count its leads under">
        <select name="source_id" required defaultValue={v.source_id ?? ''} className={control}>
          <option value="" disabled>Pick a source</option>
          {sources.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
        </select>
      </Field>
      <Field label="Centre">
        <select name="centre_id" defaultValue={v.centre_id ?? ''} className={control}>
          <option value="">All centres</option>
          {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </Field>
      <Field label="Budget in rupees (optional)"><input name="budget" inputMode="numeric" defaultValue={v.budget ?? ''} className={control} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts (optional)"><input type="date" name="starts_on" defaultValue={v.starts_on ?? ''} className={control} /></Field>
        <Field label="Ends (optional)"><input type="date" name="ends_on" defaultValue={v.ends_on ?? ''} className={control} /></Field>
      </div>
      <Field label="Page the QR code opens (optional)"><input name="target_url" maxLength={500} defaultValue={v.target_url ?? ''} placeholder="Leave empty to open the Health1 enquiry form" className={control} /></Field>
      <Field label="Note (optional)"><input name="note" maxLength={500} defaultValue={v.note ?? ''} className={control} /></Field>
      <Go label="Add campaign and make its QR code" />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </form>
  );
}

export function SpendForm({ campaignId, today }: { campaignId: string; today: string }) {
  const [state, action] = useFormState<MarketingState, FormData>(addSpend, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="campaign_id" value={campaignId} />
      <div className="grid grid-cols-2 gap-3">
        <Field label="Date"><input type="date" name="spent_on" required defaultValue={today} max={today} className={control} /></Field>
        <Field label="Amount in rupees"><input name="amount" required inputMode="numeric" className={control} /></Field>
      </div>
      <Field label="What for (optional)"><input name="description" maxLength={200} className={control} /></Field>
      <Go label="Add spend" />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Spend added.</p> : null}
    </form>
  );
}
