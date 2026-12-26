'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, fieldClass, Note, OneOf, Problem, Save } from '@/components/line/pick';
import { placeOrder, type OrderState } from '../diagnostics/actions';
import { askOpinion, closeComplaint, closeOpinion, openComplaint, raiseRequest, recordRound, setFlag, setPlan, type StayState } from './actions';

type Option = { value: string; label: string };
const Stay = ({ id }: { id: string }) => <input type="hidden" hidden name="admission_id" value={id} />;
const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-semibold">{children}</span>;
const Saved = ({ on, children }: { on?: boolean; children: React.ReactNode }) => (on ? <p role="status" className="rounded-lg bg-teal-50 px-4 py-3 text-base font-semibold text-teal-900">{children}</p> : null);

/** The plan for today and the day the patient goes home, written after the doctor's round. */
export function PlanForm({ stay, plan, goes }: { stay: string; plan: string; goes: string }) {
  const [state, action] = useFormState<StayState, FormData>(setPlan, {});
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <label className="block"><Label>What will happen today?</Label><textarea name="plan" required minLength={2} maxLength={1000} rows={3} defaultValue={plan} className={`${fieldClass} py-2.5`} /></label>
      <DayPick name="expected_discharge_on" label="When will the patient go home?" value={goes} />
      <Problem error={state.error} />
      <Save wide>Save the plan</Save>
    </form>
  );
}

export function FlagForm({ stay, flags }: { stay: string; flags: Option[] }) {
  const [state, action] = useFormState<StayState, FormData>(setFlag, {}); const [flag, setCode] = useState('');
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} /><input type="hidden" hidden name="raise" value="yes" />
      <OneOf name="flag_code" label="What should everyone know?" options={flags} value={flag} onPick={setCode} />
      <Note /><Problem error={state.error} /><Save>Show it on every list</Save>
    </form>
  );
}

/** Something the patient or family needs: the right desk gets it at once. */
export function RequestForm({ stay, types }: { stay: string; types: Option[] }) {
  const [state, action] = useFormState<StayState, FormData>(raiseRequest, {}); const [type, setType] = useState('');
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <OneOf name="type_code" label="What is needed?" options={types} value={type} onPick={setType} />
      <Note /><Problem error={state.error} /><Save>Send to the desk</Save>
    </form>
  );
}

const ROUND: [string, string][] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Bill explained']];
/** The bedside round: five marks from 1 to 5, asked at the bed. */
export function RoundForm({ stay }: { stay: string }) {
  const [state, action] = useFormState<StayState, FormData>(recordRound, {}); const [marks, setMarks] = useState<Record<string, string>>({});
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <p className="text-base text-slate-600">Ask the patient or family. 1 is poor, 5 is very good.</p>
      {ROUND.map(([k, label]) => (
        <fieldset key={k} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1.5"><legend className="sr-only">{label}</legend><span className="text-base font-semibold" aria-hidden>{label}</span><input type="hidden" hidden name={k} value={marks[k] ?? ''} />
          <span className="flex gap-1.5">{['1', '2', '3', '4', '5'].map((n) => <button key={n} type="button" aria-pressed={marks[k] === n} onClick={() => setMarks((m) => ({ ...m, [k]: n }))} className={`h-12 w-12 rounded-lg border text-lg ${marks[k] === n ? 'border-teal-700 bg-teal-700 font-semibold text-white' : 'border-slate-300 bg-white hover:border-teal-700'}`}>{n}</button>)}</span>
        </fieldset>))}
      <label className="block"><Label>What did they say?</Label><textarea name="comment" maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} /><Save>Save the round</Save>
    </form>
  );
}

const ABOUT: Option[] = [['doctor', 'Doctor'], ['nursing', 'Nursing'], ['room', 'Room'], ['food', 'Food'], ['billing', 'Billing'], ['other', 'Something else']].map(([value, label]) => ({ value, label }));
export function ComplaintForm({ stay }: { stay: string }) {
  const [state, action] = useFormState<StayState, FormData>(openComplaint, {}); const [about, setAbout] = useState('');
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <OneOf name="department" label="What is the complaint about?" options={ABOUT} value={about} onPick={setAbout} />
      <label className="block"><Label>What did they say?</Label><textarea name="detail" required minLength={2} maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} /><Save>Save the complaint</Save>
    </form>
  );
}
export function CloseComplaint({ stay, complaint }: { stay: string; complaint: string }) {
  const [state, action] = useFormState<StayState, FormData>(closeComplaint, {});
  return <form action={action} className="mt-2 space-y-3"><Stay id={stay} /><input type="hidden" hidden name="complaint_id" value={complaint} /><label className="block"><Label>What was done about it?</Label><input name="note" required minLength={2} maxLength={500} autoComplete="off" className={fieldClass} /></label><Problem error={state.error} /><Save kind="plain">Close the complaint</Save></form>;
}

/** Asks a doctor of another speciality to see the patient. */
export function OpinionForm({ stay, specialities, doctors }: { stay: string; specialities: Option[]; doctors: (Option & { speciality: string })[] }) {
  const [state, action] = useFormState<StayState, FormData>(askOpinion, {}); const [spec, setSpec] = useState('');
  const mine = doctors.filter((d) => d.speciality === spec);
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <label className="block"><Label>Which speciality?</Label><select name="speciality_id" required value={spec} onChange={(e) => setSpec(e.target.value)} className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>{specialities.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
      {mine.length > 0 ? <label className="block"><Label>Which doctor?</Label><select name="consultant_id" defaultValue="" className={fieldClass}><option value="">Any doctor of this speciality</option>{mine.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label> : null}
      <label className="block"><Label>What do you want to know?</Label><textarea name="reason" required minLength={3} maxLength={500} rows={2} className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} /><Save>Ask the doctor</Save>
    </form>
  );
}
export function AnswerOpinion({ stay, consult }: { stay: string; consult: string }) {
  const [state, action] = useFormState<StayState, FormData>(closeOpinion, {});
  return (
    <form action={action} className="mt-2 space-y-3">
      <Stay id={stay} /><input type="hidden" hidden name="consult_id" value={consult} />
      <label className="block"><Label>What is the opinion?</Label><textarea name="note" required minLength={3} maxLength={1000} rows={2} className={`${fieldClass} py-2.5`} /></label>
      <label className="flex min-h-11 items-center gap-3 text-base"><input type="checkbox" name="cancel" value="yes" className="h-6 w-6" /><span>It is no longer needed (say why above)</span></label>
      <Problem error={state.error} /><Save>Save</Save>
    </form>
  );
}

const URGENT: Option[] = [{ value: 'routine', label: 'Routine' }, { value: 'urgent', label: 'Urgent' }, { value: 'stat', label: 'At once' }];
/** Orders a test for a patient in bed: the lab or the scan room has it at once. */
export function OrderForm({ stay, kinds, tests }: { stay: string; kinds: Option[]; tests: { name: string; kind: string }[] }) {
  const [state, action] = useFormState<OrderState, FormData>(placeOrder, {}); const [kind, setKind] = useState(''); const [urgency, setUrgency] = useState('routine');
  return (
    <form action={action} className="space-y-4">
      <Stay id={stay} />
      <OneOf name="order_kind" label="What kind of test?" options={kinds} value={kind} onPick={setKind} />
      <label className="block"><Label>Which test?</Label><input name="test_name" required minLength={2} maxLength={120} list="known-tests" autoComplete="off" className={fieldClass} /></label>
      <datalist id="known-tests">{tests.filter((t) => !kind || t.kind === kind).map((t) => <option key={t.name} value={t.name} />)}</datalist>
      <OneOf name="urgency" label="How soon?" options={URGENT} value={urgency} onPick={setUrgency} />
      <Problem error={state.error} /><Save>Order the test</Save>
    </form>
  );
}

export { Saved };
