'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { addHuddleAction, type HuddleState } from './actions';

function Go() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60 sm:w-auto">{pending ? 'Saving…' : 'Add action'}</button>;
}

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';

/** One action from the huddle: what, who and by when. */
export function ActionForm({ centre, people }: { centre: string; people: { staff_id: string; full_name: string; role_names: string }[] }) {
  const [state, action] = useFormState<HuddleState, FormData>(addHuddleAction, {});
  const v = state.saved ? {} : state.values ?? {};
  return (
    <form action={action} key={state.saved ? Date.now() : 'form'} className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr_auto] sm:items-end">
      <input type="hidden" hidden name="centre" value={centre} />
      <label className="block"><span className="mb-1 block text-sm font-medium">What needs to be done</span>
        <input name="title" required minLength={3} maxLength={200} defaultValue={v.title} placeholder="For example: free two beds on 3rd floor by noon" className={control} /></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">Who</span>
        <select name="owner" required defaultValue={v.owner ?? ''} className={control}>
          <option value="" disabled>Pick a person</option>
          {people.map((p) => <option key={p.staff_id} value={p.staff_id}>{p.full_name} ({p.role_names})</option>)}
        </select></label>
      <label className="block"><span className="mb-1 block text-sm font-medium">By when</span>
        <select name="due" defaultValue={v.due ?? 'evening'} className={control}>
          <option value="noon">Today 1 pm</option><option value="evening">Today 6 pm</option><option value="tomorrow">Tomorrow 1 pm</option><option value="week">Within a week</option>
        </select></label>
      <Go />
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800 sm:col-span-4">{state.error}</p> : null}
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900 sm:col-span-4">Added. It is now in that person’s My work.</p> : null}
    </form>
  );
}
