'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { addReview, recordReply, type ReviewState } from './actions';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}

export function ReviewForm({ centres, doctors, today }: { centres: Option[]; doctors: Option[]; today: string }) {
  const [state, action] = useFormState<ReviewState, FormData>(addReview, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <Field label="Centre">
        <select name="centre_id" required defaultValue={v.centre_id ?? ''} className={`${control} h-12`}>
          <option value="" disabled>Pick a centre</option>
          {centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </Field>
      <fieldset>
        <legend className="mb-1 block text-sm font-medium">Stars</legend>
        <div className="grid grid-cols-5 gap-2">
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-base font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-fg">
              <input type="radio" name="rating" value={n} required defaultChecked={v.rating === String(n)} className="sr-only" />{n} ★
            </label>
          ))}
        </div>
      </fieldset>
      <Field label="Where it was posted">
        <select name="platform" defaultValue={v.platform ?? 'google'} className={`${control} h-12`}>
          <option value="google">Google</option><option value="practo">Practo</option><option value="justdial">Justdial</option><option value="facebook">Facebook</option><option value="other">Other</option>
        </select>
      </Field>
      <Field label="Day of the review"><input type="date" name="reviewed_on" required max={today} defaultValue={v.reviewed_on ?? today} className={`${control} h-12`} /></Field>
      <Field label="About a doctor (optional)">
        <select name="consultant_id" defaultValue={v.consultant_id ?? ''} className={`${control} h-12`}>
          <option value="">The centre, not one doctor</option>
          {doctors.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
        </select>
      </Field>
      <Field label="Name shown on the review (optional)"><input name="reviewer_name" maxLength={120} defaultValue={v.reviewer_name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="What they wrote (optional)"><textarea name="review_text" maxLength={2000} rows={4} defaultValue={v.review_text ?? ''} className={`${control} py-2`} /></Field>
      <Field label="Link to the review (optional)"><input name="review_url" maxLength={500} defaultValue={v.review_url ?? ''} placeholder="https://" className={`${control} h-12`} /></Field>
      <Go label="Add review" />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </form>
  );
}

export function ReplyForm({ id }: { id: string }) {
  const [state, action] = useFormState<ReviewState, FormData>(recordReply, {});
  if (state.saved) return <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Reply recorded.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="id" value={id} />
      <Field label="The reply you posted"><textarea name="reply_text" required minLength={10} maxLength={2000} rows={4} defaultValue={state.values?.reply_text ?? ''} className={`${control} py-2`} /></Field>
      <Go label="Record the reply" />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </form>
  );
}
