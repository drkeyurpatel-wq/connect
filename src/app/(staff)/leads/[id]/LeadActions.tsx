'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { bigClass, fieldClass, Note, OneOf, Picked, Problem, ReasonPick, Save, WhenPick } from '@/components/line/pick';
import type { Reason } from '@/lib/answers';
import { assignLead, changeLead, type LeadState } from '../actions';

type What = 'call' | 'later' | 'no' | 'give';
const WORD: Record<What, string> = { call: 'Write down a call', later: 'Call again later', no: 'Not interested, or wrong number', give: 'Give it to somebody else' };
const RESULT = [{ value: 'spoke', label: 'Spoke to the patient' }, { value: 'no_answer', label: 'No answer' }, { value: 'busy', label: 'Busy' }, { value: 'switched_off', label: 'Switched off' }];

/** What to do with an enquiry when no call is waiting: write down a call, fix the next one, close it, or give it to somebody. */
export function ChangeLead({ id, reasons, staff }: { id: string; reasons: Reason[]; staff: { id: string; name: string }[] }) {
  const [what, setWhat] = useState<What | ''>(''); const [result, setResult] = useState('');
  const [state, action] = useFormState<LeadState, FormData>(async (prev, form) => { const r = await changeLead(prev, form); if (!r.error) setWhat(''); return r; }, {});
  if (what === '') return (
    <div>
      {state.notice ? <p role="status" className="mb-3 rounded-md bg-teal-50 px-3 py-2 text-grid font-semibold text-teal-900">{state.notice}</p> : null}
      <div className="grid gap-2.5 sm:grid-cols-2">{(['call', 'later', 'no', ...(staff.length > 0 ? ['give' as const] : [])] as What[]).map((w) => <button key={w} type="button" onClick={() => setWhat(w)} className={bigClass}>{WORD[w]}</button>)}</div>
    </div>
  );
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="lead_id" value={id} /><input type="hidden" hidden name="what" value={what} />
      <Picked label={WORD[what]} onChange={() => setWhat('')} />
      {what === 'call' ? <OneOf name="outcome" label="What happened?" options={RESULT} value={result} onPick={setResult} /> : what === 'later' ? <WhenPick /> : what === 'no' ? <ReasonPick reasons={reasons} />
        : <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">Who takes it?</span><select name="staff_id" required defaultValue="" className={fieldClass} data-keep-words><option value="" disabled data-words>Pick one</option>{staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
      {what === 'give' ? null : <Note />}
      <Problem error={state.error} />
      <Save wide>Save</Save>
    </form>
  );
}

export function TakeLead({ id, me }: { id: string; me: string }) {
  const [state, action] = useFormState<LeadState, FormData>(assignLead, {});
  return <form action={action}><input type="hidden" hidden name="lead_id" value={id} /><input type="hidden" hidden name="staff_id" value={me} /><Save kind="plain">I take this enquiry</Save><Problem error={state.error} /></form>;
}
