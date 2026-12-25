'use client';

import { useFormState } from 'react-dom';
import { Problem, Save } from './pick';

type Answer = { error?: string };

/** One button that does one thing at once. When the hospital's rules refuse it, the reason is said under the button. */
export function OneTap<S extends Answer>({ action, fields, children, kind = 'main', wide }: { action: (before: S, form: FormData) => Promise<S>; fields: Record<string, string>; children: React.ReactNode; kind?: 'main' | 'plain'; wide?: boolean }) {
  const [state, run] = useFormState<Answer, FormData>(action as unknown as (before: Answer, form: FormData) => Promise<Answer>, {});
  return (
    <form action={run} className="space-y-2">
      {Object.entries(fields).map(([k, v]) => <input key={k} type="hidden" name={k} value={v} />)}
      <Save kind={kind} wide={wide}>{children}</Save>
      <Problem error={state.error} />
    </form>
  );
}
