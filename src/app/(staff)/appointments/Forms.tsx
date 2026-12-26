'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { useRouter } from 'next/navigation';
import { bigClass, BigSave, fieldClass, Note, OneOf, Picked, Problem, ReasonPick, Save, SlotPicker } from '@/components/line/pick';
import type { Doctor, Reason } from '@/lib/answers';
import { bookAppointment, cancelAppointment, markNoShow, moveAppointment, type ApptState } from './actions';

/** Move it, cancel it, or mark that the patient did not come. Only what the picked answer needs is asked. */
export function ChangeAppointment({ id, centre, doctor, past, reasons }: { id: string; centre: string; doctor: Doctor; past: boolean; reasons: Reason[] }) {
  const [what, setWhat] = useState<'' | 'move' | 'cancel'>('');
  const [state, action] = useFormState<ApptState, FormData>((prev, f) => (f.get('what') === 'move' ? moveAppointment : f.get('what') === 'cancel' ? cancelAppointment : markNoShow)(prev, f), {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="appointment_id" value={id} />
      {what === '' ? (
        <div className="grid gap-2.5 sm:grid-cols-2">
          <button type="button" onClick={() => setWhat('move')} className={bigClass}>Move to another time</button><button type="button" onClick={() => setWhat('cancel')} className={bigClass}>Cancel the appointment</button>
          {past ? <BigSave name="what" value="no_show">Patient did not come</BigSave> : null}
        </div>
      ) : (
        <><input type="hidden" hidden name="what" value={what} /><Picked label={what === 'move' ? 'Move to another time' : 'Cancel the appointment'} onChange={() => setWhat('')} />
          {what === 'move' ? <SlotPicker centre={centre} doctors={[doctor]} doctor={doctor.id} /> : <><ReasonPick reasons={reasons} /><Note /></>}
          <Save wide>{what === 'move' ? 'Move it' : 'Cancel it'}</Save></>
      )}
      <Problem error={state.error} />
    </form>
  );
}

/** A doctor, a day, a time and the kind of visit, on one page. */
export function BookForm({ person, lead, centre, centres, doctors, doctor, speciality, types, seen, from = null }: { person: string; lead: string | null; centre: string; centres: { id: string; name: string }[]; doctors: Doctor[]; doctor: string | null; speciality: string | null; types: { code: string; name: string }[]; seen: boolean ; /** The day the patient asked for. */ from?: string | null }) {
  const [state, action] = useFormState<ApptState, FormData>(bookAppointment, {});
  const [type, setType] = useState(seen ? 'FOLLOW_UP' : 'NEW'); const router = useRouter();
  return (
    <form action={action} className="mt-6 max-w-2xl space-y-5">
      {lead ? <input type="hidden" hidden name="lead_id" value={lead} /> : <input type="hidden" hidden name="person_id" value={person} />}<input type="hidden" hidden name="centre_id" value={centre} />
      {centres.length > 1 ? <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">Hospital</span><select value={centre} onChange={(e) => router.replace(`/appointments/new?${new URLSearchParams({ ...(lead ? { lead } : { person }), centre: e.target.value })}`)} className={fieldClass} data-keep-words>{centres.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label> : null}
      {doctors.length === 0 ? <p className="rounded-md bg-amber-50 px-3 py-2 text-grid text-amber-950">No doctor has OPD timings at this hospital yet. An admin adds them in Settings, under OPD timings.</p> : (
        <>
          <SlotPicker key={centre} centre={centre} doctors={doctors} doctor={doctor} speciality={speciality} from={from} />
          <OneOf name="type_code" label="What for?" options={types.map((t) => ({ value: t.code, label: t.name }))} value={type} onPick={setType} />
          <Note />
          <Problem error={state.error} />
          <Save wide>Book the appointment</Save>
        </>
      )}
    </form>
  );
}
