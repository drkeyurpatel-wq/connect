'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { seeReport, type DoState } from '@/app/(staff)/do/actions';
import { DayPick, fieldClass, Note, OneOf, Problem, Save } from './pick';

const NEXT = [{ value: 'fine', label: 'All fine' }, { value: 'come_back', label: 'Come back to me' }, { value: 'surgery', label: 'Needs an operation' }, { value: 'call_now', label: 'I want to speak to them today' }];
/** The same answers, for a desk that writes down what the doctor said. */
const SAID: Record<string, string> = { fine: 'All fine', come_back: 'Come back to the doctor', surgery: 'Needs an operation', call_now: 'Speak to the patient today' };
const AFTER: Record<string, string> = {
  fine: 'The desk tells the patient.', come_back: 'The call centre calls the patient and books the visit.', surgery: 'A counsellor takes the patient from here.', call_now: 'The desk calls the patient now.', bed: 'The ward sees that you have seen it.',
};

/** The doctor has seen a report: what is next for the patient? The answer goes to the desk that has to act on it. */
export function SeeReport({ id, inBed, home, desk }: { id: string; inBed: boolean; home?: boolean; desk?: boolean }) {
  const [state, action] = useFormState<DoState, FormData>(seeReport, {});
  const [next, setNext] = useState(inBed ? 'fine' : '');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="order_id" value={id} /><input type="hidden" hidden name="next" value={next} />{home ? <input type="hidden" hidden name="go" value="home" /> : null}
      {inBed ? null : <OneOf label={desk ? 'What did the doctor say?' : 'You have seen the report. What is next?'} options={desk ? NEXT.map((o) => ({ ...o, label: SAID[o.value] })) : NEXT} value={next} onPick={setNext} />}
      {next === 'come_back' ? <DayPick label="When?" from="tomorrow" quick={[{ label: 'Tomorrow', days: 1 }, { label: 'In 3 days', days: 3 }, { label: 'In 1 week', days: 7 }, { label: 'In 2 weeks', days: 14 }, { label: 'In 1 month', days: 30 }]} /> : null}
      {next === 'surgery' ? <label className="block"><span className="mb-1 block text-head font-semibold xl:text-grid">Which operation or treatment?</span><input name="what" maxLength={200} autoComplete="off" className={fieldClass} /></label> : null}
      {next ? <Note /> : null}
      <Problem error={state.error} />
      {next ? <div className="flex flex-wrap items-center gap-x-4 gap-y-2"><Save>{!inBed ? 'Save' : desk ? 'The doctor has seen it' : 'I have seen it'}</Save><p className="text-grid text-slate-600">{AFTER[inBed ? 'bed' : next]}</p></div> : null}
    </form>
  );
}
