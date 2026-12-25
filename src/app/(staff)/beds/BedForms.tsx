'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { BedPick, type FreeBed } from '@/components/line/BedPick';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { assignBed, directAdmission, reserveBed, setBedStatus, transferBed, type BedState } from './actions';

type Option = { value: string; label: string };

/** A bed for a patient who has arrived. A bed kept for the patient is one tap; any other free bed is picked from the buttons. */
export function GiveBed({ admission, beds, held }: { admission: string; beds: FreeBed[]; held?: FreeBed }) {
  const [state, action] = useFormState<BedState, FormData>(assignBed, {});
  const [open, setOpen] = useState(false); const [code, setCode] = useState('');
  if (!open) return (
    <div className="mt-3 flex flex-wrap justify-end gap-2">
      {held ? <form action={action}><input type="hidden" hidden name="admission_id" value={admission} /><input type="hidden" hidden name="bed_id" value={held.id} /><Save>Admit to {held.code}</Save></form> : null}
      <button type="button" onClick={() => setOpen(true)} className={buttonClass(held ? 'plain' : 'main')}>{held ? 'Another bed' : 'Give a bed'}</button>
      <div className="basis-full"><Problem error={state.error} /></div>
    </div>
  );
  return (
    <form action={action} className="mt-3 space-y-4 border-t border-slate-200 pt-4">
      <input type="hidden" hidden name="admission_id" value={admission} />
      <BedPick beds={beds} onPick={(b) => setCode(b.code)} />
      <Problem error={state.error} />
      <div className="flex flex-wrap gap-2">{beds.length > 0 ? <Save>{code ? `Admit to ${code}` : 'Admit'}</Save> : null}<button type="button" onClick={() => setOpen(false)} className={buttonClass('plain')}>Not now</button></div>
    </form>
  );
}

/** Moves a patient to another free bed. The old bed goes for cleaning by itself. */
export function MoveBed({ admission, beds }: { admission: string; beds: FreeBed[] }) {
  const [state, action] = useFormState<BedState, FormData>(transferBed, {}); const [code, setCode] = useState('');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="admission_id" value={admission} />
      <BedPick beds={beds} onPick={(b) => setCode(b.code)} />
      <Problem error={state.error} />
      {beds.length > 0 ? <Save>{code ? `Move to ${code}` : 'Move'}</Save> : null}
    </form>
  );
}

/** Keeps a free bed for a patient with an admission date. */
export function HoldBed({ bed, patients }: { bed: string; patients: Option[] }) {
  const [state, action] = useFormState<BedState, FormData>(reserveBed, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="bed_id" value={bed} />
      <label className="block"><span className="mb-1 block text-base font-semibold">For which patient?</span>
        <select name="case_id" required defaultValue="" className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>{patients.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></label>
      <Problem error={state.error} />
      <Save>Keep this bed</Save>
    </form>
  );
}

/** Picks a free bed for one patient who is coming in. */
export function KeepBed({ caseId, beds }: { caseId: string; beds: FreeBed[] }) {
  const [state, action] = useFormState<BedState, FormData>(reserveBed, {}); const [code, setCode] = useState('');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="case_id" value={caseId} /><input type="hidden" hidden name="then" value="beds" />
      <BedPick beds={beds} onPick={(b) => setCode(b.code)} />
      <Problem error={state.error} />
      {beds.length > 0 ? <Save wide>{code ? `Keep ${code}` : 'Keep the bed'}</Save> : null}
    </form>
  );
}

/** Takes a bed out of use, with the reason. */
export function OutOfUse({ bed }: { bed: string }) {
  const [state, action] = useFormState<BedState, FormData>(setBedStatus, {}); const [why, setWhy] = useState('');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="bed_id" value={bed} />
      <OneOf name="status" label="Why?" options={[{ value: 'maintenance', label: 'It needs a repair' }, { value: 'blocked', label: 'It must stay empty' }]} value={why} onPick={setWhy} />
      <label className="block"><span className="mb-1 block text-base font-semibold">What is wrong?</span><input name="note" required maxLength={200} autoComplete="off" className={fieldClass} /></label>
      <Problem error={state.error} />
      <Save>Take out of use</Save>
    </form>
  );
}

/** An emergency or direct admission: the patient goes to the bed first, the papers come after. */
export function DirectAdmission({ centre, doctors, beds, person }: { centre: string; doctors: Option[]; beds: FreeBed[]; person: { id: string; label: string } | null }) {
  const [state, action] = useFormState<BedState, FormData>(directAdmission, {});
  const v = state.values ?? {}; const [type, setType] = useState(v.admission_type ?? 'emergency');
  return (
    <form action={action} className="mt-5 max-w-2xl space-y-5">
      <input type="hidden" hidden name="centre_id" value={centre} />
      <OneOf name="admission_type" label="Is it an emergency?" options={[{ value: 'emergency', label: 'Yes, emergency' }, { value: 'direct', label: 'No, direct admission' }]} value={type} onPick={setType} />
      {person ? <><input type="hidden" hidden name="person_id" value={person.id} /><p className="rounded-lg bg-teal-50 px-4 py-3 text-lg font-semibold" data-keep-words>{person.label}</p></> : (
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="mb-1 block text-base font-semibold">Mobile number (patient or family)</span><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="off" className={fieldClass} /></label>
          <label className="block"><span className="mb-1 block text-base font-semibold">Patient’s name</span><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="off" className={fieldClass} /></label>
        </div>
      )}
      <label className="block"><span className="mb-1 block text-base font-semibold">Doctor</span>
        <select name="consultant_id" required defaultValue={v.consultant_id ?? ''} className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>{doctors.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}</select></label>
      <div><p className="mb-2 text-base font-semibold">Bed</p><BedPick beds={beds} value={v.bed_id ?? ''} /></div>
      {!person ? <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" name="is_training" className="h-6 w-6" /><span>Practice record, not a real patient</span></label> : null}
      <Problem error={state.error} />
      <Save wide>Admit now</Save>
    </form>
  );
}
