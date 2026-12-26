'use client';

import { useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { bookAppointment } from '@/app/(staff)/appointments/actions';
import type { Week } from '@/lib/booking';
import { Act, Field, field, Go, Pick } from './step-parts';
import { btn, cx, Panel, PanelHead } from './ui';
import { PickedTime, useWeek, WeekPick } from './WeekPick';

export function AfterError({ state, run }: { state: { error?: string }; run: () => void }) { const now = useRef(run); now.current = run; useEffect(() => { if (state.error) now.current(); }, [state]); return null; }

/** An appointment, booked with the free times of all doctors in view: pick a cell, then the time. What fits best is offered at the top. */
export function BookVisit({ person, lead, centre, centres, first, types, seen, speciality, wish, part, aside }: { person: string; lead: string | null; centre: string; centres: { id: string; name: string }[]; first: Week; types: { code: string; name: string }[]; /** The doctor the patient saw last. */ seen: string | null; speciality: string | null; /** The day and the part of the day the patient asked for. */ wish: string | null; part: string | null; aside?: React.ReactNode }) {
  const router = useRouter(); const b = useWeek({ centre, first, seen, speciality, wish }); const [type, setType] = useState(seen ? 'FOLLOW_UP' : 'NEW'); const save = useRef<HTMLDivElement>(null);
  return (
    <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]">
      <div className="min-w-0"><WeekPick b={b} wish={wish} part={part} seen={seen} onPicked={() => { if (window.innerWidth < 1024) setTimeout(() => save.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }}
        hospitals={centres.length > 1 ? <span className="w-full sm:w-36"><select value={centre} aria-label="Hospital" data-keep-words onChange={(e) => router.replace(`/appointments/new?${new URLSearchParams({ ...(lead ? { lead } : { person }), centre: e.target.value })}`)} className={field}>{centres.map((c) => <option key={c.id} value={c.id}>{c.name.replace(/^Health1 /, '')}</option>)}</select></span> : null} /></div>
      <div ref={save} className="scroll-mt-20 space-y-3">
        <Panel><PanelHead title="The appointment" />
          <Act action={bookAppointment} fields={{ ...(lead ? { lead_id: lead } : { person_id: person }), centre_id: centre, consultant_id: b.at?.doc ?? '', slot: b.slot, needs_slot: 'yes' }} className="space-y-3 p-3">{(state) => (<>
            <AfterError state={state} run={b.again} />
            <PickedTime b={b} />
            <Pick name="type_code" label="What for?" options={types.map((t) => [t.code, t.name])} value={type} onPick={setType} small />
            <Field label="Note for the doctor or the front desk"><input name="note" maxLength={500} className={field} /></Field>
            {b.slot ? <Go>Book the appointment</Go> : <button type="button" disabled className={cx(btn('main', 'md'), 'w-full max-lg:h-11')}>Book the appointment</button>}</>)}
          </Act></Panel>
        {aside}
      </div>
    </div>
  );
}
