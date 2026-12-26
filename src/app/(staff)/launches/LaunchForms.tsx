'use client';

import { useState } from 'react';
import { Check, RotateCcw } from 'lucide-react';
import { Act, Field, field, Go } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { setStep, startLaunch, stopLaunch, type LaunchState } from './actions';

export function StartLaunchForm({ doctors, today }: { doctors: { id: string; label: string }[]; today: string }) {
  return (
    <Act<LaunchState> action={startLaunch} className="space-y-3">
      <Field label="Doctor"><select name="consultant" required defaultValue="" className={field} data-keep-words><option value="" disabled data-words>Pick the doctor who joins</option>{doctors.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}</select></Field>
      <Field label="Joining day"><input name="joining_on" type="date" required defaultValue={today} className={field} /></Field>
      <Field label="Note, if any"><input name="note" maxLength={500} placeholder="For example: joint replacement, OPD on Tuesday and Friday" className={field} /></Field>
      <Go>Start the launch</Go>
    </Act>
  );
}

/** One tap for "done". A note can be added first. */
export function StepButtons({ id, done, label }: { id: string; done: boolean; label: string }) {
  const [note, setNote] = useState(false);
  if (done) return <Act<LaunchState> action={setStep} fields={{ id, done: '0' }}><button type="submit" className={cx(btn('quiet'), 'h-11 md:h-8')} aria-label={`${label}: open again`}><RotateCcw className="h-3.5 w-3.5" aria-hidden /><span>Open again</span></button></Act>;
  return (
    <Act<LaunchState> action={setStep} fields={{ id, done: '1' }} className="flex flex-wrap items-center gap-1.5">
      {note ? <input name="note" maxLength={300} autoFocus aria-label="Note" placeholder="Note" className={cx(field, 'w-full md:w-56')} /> : <button type="button" onClick={() => setNote(true)} className={cx(btn('quiet'), 'h-11 md:h-8')}>Add a note</button>}
      <button type="submit" className={cx(btn(), 'h-11 md:h-8')} aria-label={`${label}: done`}><Check className="h-3.5 w-3.5" aria-hidden /><span>Done</span></button>
    </Act>
  );
}

export function StopLaunchForm({ id }: { id: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={cx(btn('quiet'), 'h-11 md:h-8')}>Stop this launch</button>;
  return (
    <Act<LaunchState> action={stopLaunch} fields={{ id }} className="space-y-2">
      <Field label="Why is it stopped?"><input name="note" required minLength={3} maxLength={500} autoFocus className={field} /></Field>
      <div className="flex gap-1.5"><Go kind="plain" wide={false}>Stop the launch</Go><button type="button" onClick={() => setOpen(false)} className={cx(btn('quiet', 'md'), 'max-lg:h-11')}>Keep it running</button></div>
    </Act>
  );
}
