'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { createRequest, updateRequest, type CashlessState } from './actions';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending} className={`h-12 rounded-lg px-5 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>
      {pending ? 'Saving…' : label}
    </button>
  );
}
const Msg = ({ s }: { s: CashlessState }) => (
  <>
    {s.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p> : null}
    {s.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{s.saved}</p> : null}
  </>
);

/** Start a request. Pre-authorisation comes from an admission case; more approval and final approval from a stay. */
const GROUPS: [string, string][] = [['scheme', 'Government schemes'], ['insurer', 'Insurance companies'], ['tpa', 'TPAs'], ['corporate', 'Corporates']];

export function NewRequestForm({ caseId, stayId, payers, kinds }: { caseId: string; stayId: string; payers: { id: string; name: string; kind: string }[]; kinds: [string, string][] }) {
  const tpas = payers.filter((p) => p.kind === 'tpa');
  const [state, action] = useFormState<CashlessState, FormData>(createRequest, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="case" value={caseId} /><input type="hidden" name="stay" value={stayId} />
      <label className="block"><span className="mb-1 block text-sm font-medium">Kind of request</span>
        <select name="kind" defaultValue={v.kind ?? kinds[0]?.[0]} className={control}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">Insurer or scheme</span>
        <select name="payer" required defaultValue={v.payer ?? ''} className={control}>
          <option value="" disabled>Pick one</option>
          {GROUPS.map(([k, label]) => {
            const group = payers.filter((p) => p.kind === k);
            return group.length ? <optgroup key={k} label={label}>{group.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</optgroup> : null;
          })}
        </select></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">Through a TPA? (optional)</span>
        <select name="tpa" defaultValue={v.tpa ?? ''} className={control}>
          <option value="">No TPA, direct with the insurer</option>
          {tpas.map((p) => <option key={p.id} value={p.name}>{p.name}</option>)}
        </select></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">Amount to ask for, in rupees (optional now)</span>
        <input name="amount" inputMode="decimal" defaultValue={v.amount} placeholder="85000" className={control} /></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">Note (optional)</span>
        <input name="note" maxLength={500} defaultValue={v.note} className={control} /></label>
      <Go label="Start the request" />
      <Msg s={state} />
    </form>
  );
}

/** The next step for a request, in the order the desk meets them. */
export function StepForms({ id, status, requestedRupees }: { id: string; status: string; requestedRupees: string }) {
  const [state, action] = useFormState<CashlessState, FormData>(updateRequest, {});
  const hidden = <input type="hidden" name="id" value={id} />;
  return (
    <div className="space-y-4">
      {status === 'to_send' ? (
        <form action={action} className="space-y-3">
          {hidden}<input type="hidden" name="action" value="sent" />
          <label className="block"><span className="mb-1 block text-sm font-medium">Amount asked for, in rupees</span>
            <input name="amount" required inputMode="decimal" defaultValue={requestedRupees} className={control} /></label>
          <label className="block"><span className="mb-1 block text-sm font-medium">Insurer’s reference number (optional)</span>
            <input name="claim_ref" maxLength={80} className={control} /></label>
          <Go label="Sent to the insurer" />
        </form>
      ) : null}
      {status === 'sent' ? (
        <>
          <form action={action} className="space-y-3">
            {hidden}<input type="hidden" name="action" value="decided" />
            <fieldset>
              <legend className="mb-1 text-sm font-medium">What did the insurer decide?</legend>
              <div className="grid grid-cols-3 gap-2">
                {[['approved', 'Approved'], ['partly_approved', 'Part of it'], ['refused', 'Refused']].map(([k, l]) => (
                  <label key={k} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-base has-[:checked]:border-brand has-[:checked]:bg-teal-50 has-[:checked]:font-semibold">
                    <input type="radio" name="outcome" value={k} required className="sr-only" />{l}
                  </label>
                ))}
              </div>
            </fieldset>
            <label className="block"><span className="mb-1 block text-sm font-medium">Amount approved, in rupees (not needed if refused)</span>
              <input name="amount" inputMode="decimal" className={control} /></label>
            <label className="block"><span className="mb-1 block text-sm font-medium">Note (needed if refused)</span>
              <input name="note" maxLength={500} className={control} /></label>
            <Go label="Save the decision" />
          </form>
          <details className="rounded-lg border border-slate-200 p-3">
            <summary className="cursor-pointer text-sm font-medium text-brand">The insurer asked a question</summary>
            <form action={action} className="mt-3 space-y-3">
              {hidden}<input type="hidden" name="action" value="query" />
              <label className="block"><span className="mb-1 block text-sm font-medium">What did they ask?</span>
                <input name="note" required maxLength={500} className={control} /></label>
              <Go label="Save the question" tone="quiet" />
            </form>
          </details>
        </>
      ) : null}
      {status === 'query' ? (
        <form action={action}>
          {hidden}<input type="hidden" name="action" value="answered" />
          <Go label="We have answered the question" />
        </form>
      ) : null}
      {['to_send', 'sent', 'query'].includes(status) ? (
        <details className="rounded-lg border border-slate-200 p-3">
          <summary className="cursor-pointer text-sm font-medium text-brand">Withdraw this request</summary>
          <form action={action} className="mt-3 space-y-3">
            {hidden}<input type="hidden" name="action" value="withdrawn" />
            <label className="block"><span className="mb-1 block text-sm font-medium">Why?</span><input name="note" required maxLength={500} className={control} /></label>
            <Go label="Withdraw" tone="quiet" />
          </form>
        </details>
      ) : null}
      <Msg s={state} />
    </div>
  );
}
