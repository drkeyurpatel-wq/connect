'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { answerLate, tickTask, type WorkState } from '@/app/actions';
import type { Tick } from '@/lib/work';
import { buttonClass } from './Slip';

function Submit({ children, kind = 'main', name, value }: { children: React.ReactNode; kind?: 'main' | 'plain'; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" name={name} value={value} disabled={pending} className={buttonClass(kind)}>{children}</button>;
}
const Problem = ({ s }: { s: WorkState }) => (s.error ? <p role="alert" className="mt-2 text-base text-red-800">{s.error}</p> : null);

/** The button for work that is finished with one tap. */
export function TickButton({ taskId, how, subject, verb }: { taskId: string; how: Tick; subject: string | null; verb: string }) {
  const [state, action] = useFormState<WorkState, FormData>(tickTask, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="task_id" value={taskId} /><input type="hidden" hidden name="how" value={how} />{subject ? <input type="hidden" hidden name="subject_id" value={subject} /> : null}
      <Submit>{verb}</Submit><Problem s={state} />
    </form>
  );
}

/** Late work of another desk: write what you did about it, or take it over yourself. */
export function LateAnswer({ taskId, person }: { taskId: string; person: string | null }) {
  const [open, setOpen] = useState(false);
  const [state, action] = useFormState<WorkState, FormData>(answerLate, {});
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={buttonClass('main')}>Deal with it</button>;
  return (
    <form action={action} className="w-full basis-full border-t border-slate-200 pt-3">
      <input type="hidden" hidden name="task_id" value={taskId} />
      <label className="block text-base font-medium" htmlFor={`late-${taskId}`}>What did you do about it?</label>
      <textarea id={`late-${taskId}`} name="note" rows={2} maxLength={500} autoFocus placeholder="For example: spoke to the desk, they will call by 5 pm" className="mt-1 w-full rounded-lg border border-slate-300 p-3 text-base" />
      <div className="mt-2 flex flex-wrap gap-2">
        <Submit>Save</Submit>
        <Submit kind="plain" name="how" value="take">I will do it myself</Submit>
        {person ? <a href={`/people/${person}`} className={buttonClass('plain')}>Open the patient</a> : null}
      </div>
      <Problem s={state} />
    </form>
  );
}
