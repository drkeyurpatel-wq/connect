'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { setStep, startLaunch, stopLaunch, type LaunchState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Go({ label, tone = 'main', name, value }: { label: string; tone?: 'main' | 'quiet' | 'danger'; name?: string; value?: string }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" name={name} value={value} disabled={pending} className={`min-h-10 rounded-lg px-4 text-sm font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}
function Msg({ s }: { s: LaunchState }) {
  if (s.error) return <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{s.error}</p>;
  return s.saved ? <p role="status" className="mt-2 text-sm text-emerald-700">{s.saved}</p> : null;
}

export function StartLaunchForm({ doctors, today }: { doctors: { id: string; label: string }[]; today: string }) {
  const [s, action] = useFormState<LaunchState, FormData>(startLaunch, {});
  return (
    <form action={action} className="space-y-3">
      <label className="block text-sm font-medium">Doctor
        <select name="consultant" required defaultValue="" className={field}><option value="" disabled>Pick the joining doctor</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">Joining day<input name="joining_on" type="date" required defaultValue={today} className={field} /></label>
      <label className="block text-sm font-medium">Note (optional)<input name="note" maxLength={500} placeholder="e.g. Joint replacement, Tuesday and Friday OPD" className={field} /></label>
      <Go label="Start the launch" /><Msg s={s} />
    </form>
  );
}

export function StepButtons({ id, done }: { id: string; done: boolean }) {
  const [s, action] = useFormState<LaunchState, FormData>(setStep, {});
  return (
    <form action={action} className="flex flex-wrap items-center gap-2">
      <input type="hidden" hidden name="id" value={id} />
      {done ? <Go name="done" value="0" label="Open again" tone="quiet" /> : (
        <>
          <input name="note" maxLength={300} placeholder="Note (optional)" className="h-10 min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 text-sm" />
          <Go name="done" value="1" label="Done" />
        </>
      )}
      <Msg s={s} />
    </form>
  );
}

export function StopLaunchForm({ id }: { id: string }) {
  const [s, action] = useFormState<LaunchState, FormData>(stopLaunch, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="id" value={id} />
      <label className="block text-sm font-medium">Why is the launch stopped?<input name="note" required minLength={3} maxLength={500} className={field} /></label>
      <Go label="Stop the launch" tone="danger" /><Msg s={s} />
    </form>
  );
}
