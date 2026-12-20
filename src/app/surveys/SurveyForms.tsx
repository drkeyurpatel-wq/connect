'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { closeRecovery, recordSurvey, type SurveyState } from './actions';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-brand';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: SurveyState }) {
  return state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function SurveyForm({ admissionId, followupId, tags }: { admissionId: string; followupId: string; tags: Option[] }) {
  const [state, action] = useFormState<SurveyState, FormData>(recordSurvey, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="admission_id" value={admissionId} />
      <input type="hidden" name="followup_id" value={followupId} />
      <fieldset>
        <legend className="mb-1 text-sm font-medium">How likely are you to recommend Health1 to family and friends?</legend>
        <p className="mb-2 text-sm text-slate-600">0 is not at all, 10 is certainly.</p>
        <div className="grid grid-cols-6 gap-2">
          {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
            <label key={n} className="relative block cursor-pointer">
              <input type="radio" name="score" value={n} required className="peer sr-only" />
              <span className="flex h-12 items-center justify-center rounded-lg border border-slate-300 bg-white text-lg peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{n}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2 text-sm font-medium">What is the score about? Tick any that apply.</legend>
        <div className="grid grid-cols-2 gap-2">
          {tags.map((t) => (
            <label key={t.value} className="relative block cursor-pointer">
              <input type="checkbox" name="tags" value={t.value} className="peer sr-only" />
              <span className="flex min-h-12 items-center rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm peer-checked:border-brand peer-checked:bg-teal-50 peer-checked:font-semibold peer-focus-visible:ring-2 peer-focus-visible:ring-brand">{t.label}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <label className="block">
        <span className="mb-1 block text-sm font-medium">In the patient’s words (optional)</span>
        <textarea name="comment" maxLength={1000} rows={3} className={control} />
      </label>
      <Go label="Save feedback" />
      <Problem state={state} />
    </form>
  );
}

export function RecoveryCloseForm({ recoveryId }: { recoveryId: string }) {
  const [state, action] = useFormState<SurveyState, FormData>(closeRecovery, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="recovery_id" value={recoveryId} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">What did the patient say, and what was done?</span>
        <textarea name="note" required minLength={5} maxLength={1000} rows={3} className={control} />
      </label>
      <Go label="Close this case" />
      <Problem state={state} />
    </form>
  );
}
