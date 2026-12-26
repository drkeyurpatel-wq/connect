'use client';

import Link from '@/components/shared/Link';
import { useFormState, useFormStatus } from 'react-dom';
import { closeEscalation, completeTask, type CloseState, type TaskDoneState } from '@/app/actions';

export type TaskRowData = {
  id: string;
  title: string;
  colour: 'green' | 'amber' | 'red' | 'closed';
  timeText: string;
  personLine: string | null;
  href?: string | null;
  /** True when the work is done on another screen (for example a lead), so this row only opens it. */
  openOnly?: boolean;
};

const edge: Record<TaskRowData['colour'], string> = {
  green: 'border-l-emerald-500', amber: 'border-l-amber-500', red: 'border-l-red-600', closed: 'border-l-slate-300',
};
const word: Record<TaskRowData['colour'], string> = {
  green: 'text-emerald-800', amber: 'text-amber-800', red: 'text-red-800', closed: 'text-slate-600',
};
export type TaskWords = { done: string; open: string; green: string; amber: string; red: string };

function Done({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 shrink-0 rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg disabled:opacity-60">
      {pending ? '…' : label}
    </button>
  );
}

export function TaskRow({ task, words }: { task: TaskRowData; words: TaskWords }) {
  const [state, action] = useFormState<TaskDoneState, FormData>(completeTask, {});
  return (
    <li className={`rounded-xl border border-l-[6px] border-slate-200 bg-white p-4 ${edge[task.colour]}`}>
      <form action={action} className="flex items-center gap-3">
        <input type="hidden" hidden name="task_id" value={task.id} />
        <div className="min-w-0 flex-1">
          <div className="break-words text-base font-medium">
            {task.href ? <Link href={task.href} className="underline decoration-slate-300 underline-offset-4">{task.title}</Link> : task.title}
          </div>
          <div className="text-sm text-slate-600">
            {task.colour === 'closed' ? null : <span className={`font-semibold ${word[task.colour]}`}>{words[task.colour]}, </span>}{task.timeText}
            {task.personLine ? <span className="block text-slate-700">{task.personLine}</span> : null}
          </div>
        </div>
        {task.openOnly && task.href ? (
          <Link href={task.href} className="flex h-12 shrink-0 items-center rounded-lg bg-brand px-5 text-base font-semibold text-brand-fg">{words.open}</Link>
        ) : <Done label={words.done} />}
      </form>
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
    </li>
  );
}

function Close() {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className="h-12 shrink-0 rounded-lg border border-slate-400 bg-white px-5 text-base font-semibold disabled:opacity-60">
      {pending ? 'Saving…' : 'Close'}
    </button>
  );
}

export type EscalationRowData = { id: string; title: string; level: number; since: string; personLine: string | null };

/** A late task that was sent up to this role. It closes only with a note. */
export function EscalationRow({ item }: { item: EscalationRowData }) {
  const [state, action] = useFormState<CloseState, FormData>(closeEscalation, {});
  return (
    <li className="rounded-xl border border-l-[6px] border-red-200 border-l-red-600 bg-white p-4">
      <div className="break-words text-base font-medium">{item.title}</div>
      <div className="text-sm text-slate-600">
        {item.personLine ? `${item.personLine} · ` : ''}Sent up (level {item.level}) · {item.since}
      </div>
      <form action={action} className="mt-3 flex flex-wrap items-end gap-2">
        <input type="hidden" hidden name="escalation_id" value={item.id} />
        <label className="min-w-0 flex-1">
          <span className="mb-1 block text-xs font-medium text-slate-600">What was done about it?</span>
          <input name="note" required minLength={3} maxLength={500}
            className="h-12 w-full rounded-lg border border-slate-300 px-3 text-base outline-none focus:border-brand" />
        </label>
        <Close />
      </form>
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
    </li>
  );
}

