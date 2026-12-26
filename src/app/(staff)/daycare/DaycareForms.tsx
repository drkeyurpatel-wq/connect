'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { nextSteps } from '@/lib/daycare';
import { bookDaycare, stepDaycare, type DaycareState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
type Option = { id: string; name: string };

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' | 'danger' }) {
  const { pending } = useFormStatus();
  const cls = tone === 'main' ? 'bg-brand text-brand-fg' : tone === 'danger' ? 'border border-red-300 bg-white text-red-700' : 'border border-slate-300 bg-white';
  return <button type="submit" disabled={pending} className={`min-h-11 rounded-lg px-4 text-base font-semibold disabled:opacity-60 ${cls}`}>{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: DaycareState }) {
  return state.error ? <p role="alert" className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}

/** Book a session or a course: chair, doctor, what for, first day and time, how long, and how many sessions how many days apart. */
export function BookForm({ personId, chairs, doctors, today }: { personId: string; chairs: Option[]; doctors: Option[]; today: string }) {
  const [state, action] = useFormState<DaycareState, FormData>(bookDaycare, {});
  const [cycles, setCycles] = useState('1');
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person_id" value={personId} />
      <label className="block text-sm font-medium">What it is for<input name="purpose" required minLength={3} maxLength={120} placeholder="For example: Chemotherapy, or Iron infusion" className={field} /></label>
      <label className="block text-sm font-medium">Chair
        <select name="chair_id" required defaultValue="" className={field}><option value="" disabled>Choose…</option>{chairs.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
      </label>
      <label className="block text-sm font-medium">Doctor (optional)
        <select name="consultant_id" defaultValue="" className={field}><option value="">No doctor named</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">First day<input name="day" type="date" required min={today} defaultValue={today} className={field} /></label>
        <label className="block text-sm font-medium">Time<input name="start" type="time" required defaultValue="10:00" className={field} /></label>
      </div>
      <label className="block text-sm font-medium">How long
        <select name="minutes" defaultValue="120" className={field}>
          {[30, 60, 90, 120, 180, 240, 300, 360, 480].map((m) => <option key={m} value={m}>{m < 60 ? `${m} minutes` : `${m / 60} hour${m === 60 ? '' : 's'}`}</option>)}
        </select>
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block text-sm font-medium">Number of sessions<input name="cycles" type="number" min={1} max={24} value={cycles} onChange={(e) => setCycles(e.target.value)} className={field} /></label>
        <label className="block text-sm font-medium">Days apart<input name="every_days" type="number" min={0} max={90} defaultValue="21" disabled={cycles === '1'} className={field} /></label>
      </div>
      <p className="text-xs text-slate-600">For a chemotherapy course, for example 6 sessions 21 days apart. If any date clashes on the chair, nothing is booked and the dates are named.</p>
      <Go label="Book" />
      <Problem state={state} />
    </form>
  );
}

/** The one-tap steps for a session on the board. */
export function StepButtons({ sessionId, status }: { sessionId: string; status: string }) {
  const [state, action] = useFormState<DaycareState, FormData>(stepDaycare, {});
  const steps = nextSteps(status);
  if (steps.length === 0) return null;
  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {steps.map((s, i) => (
          <form key={s.step} action={action}>
            <input type="hidden" hidden name="session" value={sessionId} /><input type="hidden" hidden name="step" value={s.step} />
            <Go label={s.label} tone={i === 0 ? 'main' : 'quiet'} />
          </form>
        ))}
      </div>
      <Problem state={state} />
    </div>
  );
}

/** Cancel this session, or this and the rest of the course, with a reason. */
export function CancelForm({ sessionId, laterCount }: { sessionId: string; laterCount: number }) {
  const [state, action] = useFormState<DaycareState, FormData>(stepDaycare, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="session" value={sessionId} />
      <label className="block text-sm font-medium">Why is it cancelled?<input name="note" required maxLength={300} className={field} /></label>
      <div className="flex flex-wrap gap-2">
        <button type="submit" name="step" value="cancel" className="min-h-11 rounded-lg border border-red-300 bg-white px-4 text-base font-semibold text-red-700">Cancel this session</button>
        {laterCount > 0 ? <button type="submit" name="step" value="cancel_rest" className="min-h-11 rounded-lg border border-red-300 bg-white px-4 text-base font-semibold text-red-700">Cancel this and the {laterCount} after it</button> : null}
      </div>
      <Problem state={state} />
    </form>
  );
}
