'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { bigClass, DayPick, fieldClass, OneOf, Picked, Problem, Save } from '@/components/line/pick';
import { bookCase, cancelCase, caseStep, moveCase, saveDetails, type OtState } from './actions';

type Option = { value: string; label: string };
const LENGTHS: Option[] = [['30', '30 min'], ['60', '1 h'], ['90', '1 h 30'], ['120', '2 h'], ['180', '3 h'], ['240', '4 h']].map(([value, label]) => ({ value, label }));
const IMPLANT: Option[] = [{ value: 'no', label: 'Not needed' }, { value: 'waiting', label: 'Needed, not here yet' }, { value: 'ready', label: 'Needed, and it is here' }];
const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-semibold">{children}</span>;

function Length({ value }: { value: string }) {
  const [v, set] = useState(value); const [other, setOther] = useState(!LENGTHS.some((l) => l.value === value));
  return (
    <div><OneOf label="How long does it take?" options={[...LENGTHS, { value: 'other', label: 'Other' }]} value={other ? 'other' : v} onPick={(x) => { setOther(x === 'other'); if (x !== 'other') set(x); }} />
      {other ? <label className="mt-2 block sm:w-56"><span className="sr-only">Minutes</span><input type="number" min={10} max={720} step={5} inputMode="numeric" value={v} onChange={(e) => set(e.target.value)} className={fieldClass} aria-label="Minutes" /></label> : null}
      <input type="hidden" hidden name="duration_minutes" value={v} /></div>
  );
}

/** The one step that comes next for a case. A late start asks why; leaving the theatre asks where to. */
export function NextStep({ id, step, label, reasons, plain }: { id: string; step: string; label: string; reasons?: Option[]; plain?: boolean }) {
  const [state, action] = useFormState<OtState, FormData>(caseStep, {}); const [why, setWhy] = useState(''); const [to, setTo] = useState('');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="booking_id" value={id} /><input type="hidden" hidden name="step" value={step} />
      {reasons ? <OneOf name="reason_code" label="It starts late. Why?" options={reasons} value={why} onPick={setWhy} /> : null}
      {step === 'out' ? <OneOf name="out_to" label="Where does the patient go?" options={[{ value: 'recovery', label: 'Recovery' }, { value: 'icu', label: 'ICU' }, { value: 'ward', label: 'Ward' }]} value={to} onPick={setTo} /> : null}
      <Problem error={state.error} />
      <Save kind={plain ? 'plain' : 'main'} wide>{label}</Save>
    </form>
  );
}

/** Before the operation: another time, or not at all. */
export function ChangeCase({ id, day, time, minutes, reasons }: { id: string; day: string; time: string; minutes: number; reasons: Option[] }) {
  const [what, setWhat] = useState<'' | 'move' | 'cancel'>(''); const [why, setWhy] = useState('');
  const [state, action] = useFormState<OtState, FormData>(async (before, form) => { const r = await (form.get('what') === 'move' ? moveCase : cancelCase)(before, form); if (!r.error) setWhat(''); return r; }, {});
  if (what === '') return <div className="grid gap-2.5 sm:grid-cols-2"><button type="button" onClick={() => setWhat('move')} className={bigClass}>Move to another time</button><button type="button" onClick={() => setWhat('cancel')} className={bigClass}>Cancel the operation</button></div>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="booking_id" value={id} /><input type="hidden" hidden name="what" value={what} />
      <Picked label={what === 'move' ? 'Move to another time' : 'Cancel the operation'} onChange={() => setWhat('')} />
      {what === 'move' ? <><DayPick name="date" label="Which day?" value={day} /><label className="block sm:w-56"><Label>Start time</Label><input type="time" name="time" required defaultValue={time} className={fieldClass} /></label><Length value={String(minutes)} /></>
        : <><OneOf name="reason_code" label="Why?" options={reasons} value={why} onPick={setWhy} /><p className="text-base text-slate-600">The counsellor is asked to fix a new date and to tell the patient.</p></>}
      <Problem error={state.error} />
      <Save>{what === 'move' ? 'Save the new time' : 'Cancel the operation'}</Save>
    </form>
  );
}

/** Who gives the anaesthesia, and whether the implant is here. Can be filled in any time before the operation is over. */
export function CaseDetails({ id, anaesthetist, equipment, implant }: { id: string; anaesthetist: string; equipment: string; implant: string }) {
  const [state, action] = useFormState<OtState, FormData>(saveDetails, {}); const [what, setWhat] = useState(implant);
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" hidden name="booking_id" value={id} />
      <label className="block"><Label>Anaesthetist</Label><input name="anaesthetist" maxLength={120} defaultValue={anaesthetist} autoComplete="off" className={fieldClass} /></label>
      <OneOf name="implant" label="Implant or special items" options={IMPLANT} value={what} onPick={setWhat} />
      <label className="block"><Label>Special equipment</Label><input name="equipment" maxLength={200} defaultValue={equipment} autoComplete="off" className={fieldClass} /></label>
      <Problem error={state.error} />
      <div className="flex flex-wrap items-center gap-4"><Save>Save</Save>{state.saved ? <p role="status" className="text-base font-semibold text-teal-800">Saved.</p> : null}</div>
    </form>
  );
}

export function BookForm({ patients, theatres, preset }: { patients: (Option & { what: string; items: string; on: string })[]; theatres: Option[]; preset: string }) {
  const [state, action] = useFormState<OtState, FormData>(bookCase, {}); const v = state.values ?? {};
  const [who, setWho] = useState(v.patient ?? preset); const [theatre, setTheatre] = useState(v.theatre_id ?? (theatres.length === 1 ? theatres[0].value : '')); const [implant, setImplant] = useState(v.implant ?? '');
  const picked = patients.find((p) => p.value === who); const known = picked?.what ?? '';
  return (
    <form action={action} className="mt-5 max-w-2xl space-y-6">
      <label className="block"><Label>Patient</Label><select name="patient" required value={who} onChange={(e) => setWho(e.target.value)} className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>{patients.map((p) => <option key={p.value} value={p.value}>{p.label}</option>)}</select></label>
      <label className="block"><Label>Operation</Label><input key={known} name="procedure_text" required minLength={2} maxLength={200} defaultValue={v.procedure_text || known} autoComplete="off" className={fieldClass} /></label>
      <OneOf name="theatre_id" label="Which theatre?" options={theatres} value={theatre} onPick={setTheatre} />
      <DayPick key={`day-${who}`} name="date" label="Which day?" value={v.date || (picked?.on ?? '')} />
      <label className="block sm:w-56"><Label>Start time</Label><input type="time" name="time" required defaultValue={v.time ?? ''} className={fieldClass} /></label>
      <Length value={v.duration_minutes || '60'} />
      <div>{picked?.items ? <p className="mb-2 rounded-lg bg-amber-50 px-4 py-3 text-base text-amber-950"><span>The doctor asked for</span>: <b data-keep-words>{picked.items}</b></p> : null}<OneOf name="implant" label="Implant or special items" options={IMPLANT} value={implant} onPick={setImplant} /></div>
      <div className="grid gap-4 sm:grid-cols-2"><label className="block"><Label>Anaesthetist</Label><input name="anaesthetist" maxLength={120} defaultValue={v.anaesthetist ?? ''} autoComplete="off" className={fieldClass} /></label><label className="block"><Label>Special equipment</Label><input name="equipment" maxLength={200} defaultValue={v.equipment ?? ''} autoComplete="off" className={fieldClass} /></label></div>
      <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" name="is_emergency" className="h-6 w-6" /><span>Emergency: book it even if the theatre or the surgeon is taken</span></label>
      <Problem error={state.error} />
      <Save wide>Book the operation</Save>
    </form>
  );
}
