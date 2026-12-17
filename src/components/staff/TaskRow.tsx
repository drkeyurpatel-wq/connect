'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { completeTask, type TaskDoneState } from '@/app/actions';

export type TaskRowData = {
  id: string;
  title: string;
  colour: 'green' | 'amber' | 'red' | 'closed';
  timeText: string;
  personLine: string | null;
};

const dot: Record<TaskRowData['colour'], string> = {
  green: 'bg-emerald-500', amber: 'bg-amber-500', red: 'bg-red-600', closed: 'bg-slate-400',
};
const word: Record<TaskRowData['colour'], string> = {
  green: 'On time', amber: 'Due soon', red: 'Late', closed: 'Closed',
};

function Done() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 shrink-0 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60">
      {pending ? 'Saving…' : 'Done'}
    </button>
  );
}

export function TaskRow({ task }: { task: TaskRowData }) {
  const [state, action] = useFormState<TaskDoneState, FormData>(completeTask, {});
  return (
    <li className="rounded-xl border border-slate-200 bg-white p-4">
      <form action={action} className="flex items-center gap-3">
        <input type="hidden" name="task_id" value={task.id} />
        <span className={`h-3 w-3 shrink-0 rounded-full ${dot[task.colour]}`} aria-hidden />
        <div className="min-w-0 flex-1">
          <div className="break-words text-base font-medium">{task.title}</div>
          <div className="text-sm text-slate-600">
            {task.personLine ? `${task.personLine} · ` : ''}{word[task.colour]} · {task.timeText}
          </div>
        </div>
        <Done />
      </form>
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
    </li>
  );
}
