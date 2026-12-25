'use client';

import { useEffect, useRef } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { saveLine, startVersion, useVersion, type CardState } from './actions';

const control = 'rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';
export type DraftLine = { id: string; kind: 'criterion' | 'critical'; label: string; weight: number };

function Btn({ label, name, value, tone = 'quiet' }: { label: string; name?: string; value?: string; tone?: 'main' | 'quiet' | 'danger' }) {
  const { pending } = useFormStatus();
  const look = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-800' : 'border border-slate-400 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`h-11 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${look}`}>{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: CardState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

export function StartVersion() {
  const [state, action] = useFormState<CardState, FormData>(startVersion, {});
  return <form action={action}><Btn label="Start a new version" tone="main" /><Problem state={state} /></form>;
}

export function UseVersion({ scorecardId }: { scorecardId: string }) {
  const [state, action] = useFormState<CardState, FormData>(useVersion, {});
  return (
    <form action={action}>
      <input type="hidden" hidden name="scorecard_id" value={scorecardId} />
      <Btn label="Use this version from now on" tone="main" />
      <Problem state={state} />
    </form>
  );
}

export function LineForm({ scorecardId, line }: { scorecardId: string; line: DraftLine }) {
  const [state, action] = useFormState<CardState, FormData>(saveLine, {});
  return (
    <form action={action} className="rounded-lg border border-slate-200 p-3">
      <input type="hidden" hidden name="scorecard_id" value={scorecardId} />
      <input type="hidden" hidden name="item_id" value={line.id} />
      <input type="hidden" hidden name="kind" value={line.kind} />
      <label className="block">
        <span className="sr-only">What is checked</span>
        <input name="label" defaultValue={line.label} required minLength={3} maxLength={160} className={`${control} h-11 w-full`} />
      </label>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {line.kind === 'criterion' ? (
          <label className="block">
            <span className="mb-1 block text-xs text-slate-600">Weight</span>
            <input name="weight" type="number" inputMode="numeric" min={0} max={100} defaultValue={line.weight} required className={`${control} h-11 w-24`} />
          </label>
        ) : <input type="hidden" hidden name="weight" value="0" />}
        <Btn label="Save" name="do" value="save" />
        <Btn label="Remove" name="do" value="remove" tone="danger" />
      </div>
      <Problem state={state} />
    </form>
  );
}

export function AddLine({ scorecardId, kind }: { scorecardId: string; kind: 'criterion' | 'critical' }) {
  const [state, action] = useFormState<CardState, FormData>(saveLine, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => { if (state.saved) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="rounded-lg border border-dashed border-slate-300 p-3">
      <input type="hidden" hidden name="scorecard_id" value={scorecardId} />
      <input type="hidden" hidden name="kind" value={kind} />
      <label className="block">
        <span className="mb-1 block text-sm font-medium">{kind === 'criterion' ? 'Add a thing to check' : 'Add a critical fail'}</span>
        <input name="label" required minLength={3} maxLength={160} className={`${control} h-11 w-full`} />
      </label>
      <div className="mt-2 flex flex-wrap items-end gap-2">
        {kind === 'criterion' ? (
          <label className="block">
            <span className="mb-1 block text-xs text-slate-600">Weight</span>
            <input name="weight" type="number" inputMode="numeric" min={0} max={100} defaultValue={10} required className={`${control} h-11 w-24`} />
          </label>
        ) : <input type="hidden" hidden name="weight" value="0" />}
        <Btn label="Add" name="do" value="save" />
      </div>
      <Problem state={state} />
    </form>
  );
}
