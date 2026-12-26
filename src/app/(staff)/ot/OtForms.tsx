'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import Link from '@/components/shared/Link';
import { bigClass, fieldClass, OneOf, Picked, Problem, Save } from '@/components/line/pick';
import { cancelCase, caseStep, saveDetails, type OtState } from './actions';

type Option = { value: string; label: string };
const IMPLANT: Option[] = [{ value: 'no', label: 'Not needed' }, { value: 'waiting', label: 'Needed, not here yet' }, { value: 'ready', label: 'Needed, and it is here' }];
const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-semibold">{children}</span>;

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

/** Before the operation: another time or theatre, or not at all. */
export function ChangeCase({ id, reasons }: { id: string; reasons: Option[] }) {
  const [cancel, setCancel] = useState(false); const [why, setWhy] = useState(''); const [state, action] = useFormState<OtState, FormData>(cancelCase, {});
  if (!cancel) return <div className="grid gap-2.5 sm:grid-cols-2"><Link href={`/ot/new?move=${id}`} className={`${bigClass} flex items-center`}>Another time or theatre</Link><button type="button" onClick={() => setCancel(true)} className={bigClass}>Cancel the operation</button></div>;
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="booking_id" value={id} /><Picked label="Cancel the operation" onChange={() => setCancel(false)} />
      <OneOf name="reason_code" label="Why?" options={reasons} value={why} onPick={setWhy} /><p className="text-base text-slate-600">The counsellor is asked to fix a new date and to tell the patient.</p>
      <Problem error={state.error} /><Save>Cancel the operation</Save>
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
