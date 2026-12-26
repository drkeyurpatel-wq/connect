'use client';

import { useState } from 'react';
import { patientAlive, patientDied } from '@/app/(staff)/people/actions';
import { todayHere } from '@/lib/due';
import { Act, Field, field, Go } from './step-parts';
import { btn, cx } from './ui';

/**
 * "The patient has died": one quiet line under a call and on the patient's page. It asks for the day, says what stops, and writes it down.
 * From then on nobody calls, books or sends a message for this patient.
 */
export function DiedLine({ person, onDone, className }: { person: string; onDone?: () => void; className?: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={cx('min-h-9 text-xs font-medium text-slate-600 underline underline-offset-4 hover:text-slate-900', className)}>The patient has died</button>;
  return (
    <div className={cx('rounded-md border border-slate-300 bg-slate-50 p-3', className)}>
      <Act action={patientDied} fields={{ person_id: person }} onDone={() => { setOpen(false); onDone?.(); }} className="space-y-2.5">
        <p className="text-grid font-semibold">The patient has died</p>
        <p className="text-grid text-slate-700">Every call, visit, test and operation that is still planned stops. Nobody calls or writes to this patient any more.</p>
        <Field label="On which day?"><input type="date" name="on" required defaultValue={todayHere()} max={todayHere()} className={field} /></Field>
        <div className="flex flex-wrap gap-2"><Go wide={false}>Write it down</Go><button type="button" onClick={() => setOpen(false)} className={btn('plain', 'md')}>Go back</button></div>
      </Act>
    </div>
  );
}

/** For a manager: a wrong entry is put right. What was cancelled has to be booked again. */
export function AliveLine({ person }: { person: string }) {
  const [open, setOpen] = useState(false);
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={btn('plain')}>This is wrong</button>;
  return (
    <Act action={patientAlive} fields={{ person_id: person }} onDone={() => setOpen(false)} className="space-y-2.5 rounded-md border border-slate-300 bg-slate-50 p-3">
      <p className="text-grid text-slate-700">Visits, tests and operations that were cancelled do not come back by themselves. Book them again.</p>
      <div className="flex flex-wrap gap-2"><Go wide={false}>The patient is alive</Go><button type="button" onClick={() => setOpen(false)} className={btn('plain', 'md')}>Go back</button></div>
    </Act>
  );
}
