'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { sendSurvey, type SurveyState } from './actions';

function Go({ label, busy }: { label: string; busy: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-14 w-full rounded-lg bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{pending ? busy : label}</button>;
}

export function SurveyForm({ token, tags, w }: { token: string; tags: { code: string; name: string }[]; w: Record<string, string> }) {
  const [state, action] = useFormState<SurveyState, FormData>(sendSurvey, {});
  if (state.done) {
    return (
      <div className="space-y-4">
        <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-5 text-lg text-emerald-900">{state.already ? w.surveyDone : w.thanks}</p>
        {state.reviewUrl ? (
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-base">{w.review}</p>
            <a href={state.reviewUrl} target="_blank" rel="noopener noreferrer" className="mt-3 flex h-14 items-center justify-center rounded-lg border-2 border-brand px-4 text-lg font-semibold text-brand">{w.reviewButton}</a>
          </div>
        ) : null}
      </div>
    );
  }
  const v = state.values ?? {};
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" name="token" value={token} />
      <fieldset>
        <legend className="text-lg font-medium">{w.surveyAsk}</legend>
        <div className="mt-3 grid grid-cols-6 gap-2">
          {Array.from({ length: 11 }, (_, n) => (
            <label key={n} className="flex h-12 cursor-pointer items-center justify-center rounded-lg border border-slate-300 bg-white text-lg font-semibold has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-fg">
              <input type="radio" name="score" value={n} defaultChecked={v.score === String(n)} className="sr-only" />{n}
            </label>
          ))}
        </div>
        <div className="mt-1 flex justify-between text-sm text-slate-600"><span>0 · {w.low}</span><span>10 · {w.high}</span></div>
      </fieldset>
      {tags.length > 0 ? (
        <fieldset>
          <legend className="text-base font-medium">{w.why}</legend>
          <div className="mt-2 flex flex-wrap gap-2">
            {tags.map((t) => (
              <label key={t.code} className="flex min-h-11 cursor-pointer items-center rounded-full border border-slate-300 bg-white px-4 text-base has-[:checked]:border-brand has-[:checked]:bg-brand has-[:checked]:text-brand-fg">
                <input type="checkbox" name="tags" value={t.code} defaultChecked={(v.tags ?? []).includes(t.code)} className="sr-only" />{t.name}
              </label>
            ))}
          </div>
        </fieldset>
      ) : null}
      <label className="block"><span className="mb-1 block text-base font-medium">{w.comment}</span><textarea name="comment" maxLength={1000} rows={3} defaultValue={v.comment ?? ''} className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base" /></label>
      <Go label={w.submit} busy={w.sending} />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-base text-red-800">{state.error === 'pick' ? w.pick : state.error}</p> : null}
    </form>
  );
}
