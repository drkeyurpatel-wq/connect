'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, Note, Problem, ReasonPick, Save } from '@/components/line/pick';
import type { Reason } from '@/lib/answers';
import { saveDecision, type CaseState } from '../actions';

type Answer = '' | 'date' | 'thinking' | 'comparing' | 'lost' | 'talk';
const WORD: Record<Exclude<Answer, ''>, string> = { date: 'Fix the admission date', thinking: 'Still thinking', comparing: 'Asking other hospitals', lost: 'Not going ahead', talk: 'Only write down what was said' };
const NEXT: Partial<Record<Answer, string>> = { date: 'Every desk then gets its part of the checklist.', thinking: 'We keep calling.', comparing: 'We keep calling.', lost: 'We stop calling. The reason goes to the report.' };

/** What did the patient or family decide? The same answers as on a call, for a talk at the desk. */
export function Decision({ id, dated, reasons }: { id: string; dated: boolean; reasons: Reason[] }) {
  const [state, action] = useFormState<CaseState, FormData>(async (prev, form) => { const r = await saveDecision(prev, form); if (!r.error) setAnswer(''); return r; }, {});
  const [answer, setAnswer] = useState<Answer>('');
  const options = (['date', 'thinking', 'comparing', 'lost', 'talk'] as const).filter((a) => !dated || a === 'date' || a === 'lost' || a === 'talk');
  const label = (a: Exclude<Answer, ''>) => (a === 'date' && dated ? 'Change the admission date' : WORD[a]);
  if (answer === '') {
    return (
      <div>
        {state.notice ? <p role="status" className="mb-3 rounded-lg bg-teal-50 px-4 py-3 text-base font-semibold text-teal-900">{state.notice}</p> : null}
        <div className="grid gap-2.5 sm:grid-cols-2">{options.map((a) => (
          <button key={a} type="button" onClick={() => setAnswer(a)} className={`min-h-14 rounded-lg border px-4 text-left text-lg font-semibold ${a === 'date' && !dated ? 'border-teal-700 bg-teal-700 text-white' : 'border-slate-300 bg-white hover:border-teal-700 hover:bg-teal-50'}`}>{label(a)}</button>))}</div>
      </div>
    );
  }
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="case_id" value={id} /><input type="hidden" name="answer" value={answer} />
      <div className="flex min-h-14 items-center justify-between gap-3 rounded-lg border-2 border-teal-700 bg-teal-50 pl-4 pr-1.5"><span className="text-lg font-semibold text-teal-900">{label(answer)}</span><button type="button" onClick={() => setAnswer('')} className="min-h-12 rounded-lg px-3 text-base font-medium text-teal-800 underline underline-offset-4">Change</button></div>
      {answer === 'date' ? <DayPick label="Which day?" /> : answer === 'lost' ? <ReasonPick reasons={reasons} /> : null}
      {answer === 'date' ? null : <Note big={answer === 'talk'} label={answer === 'talk' ? 'What was said?' : undefined} />}
      <Problem error={state.error} />
      <Save wide>Save</Save>
      {NEXT[answer] ? <p className="text-base text-slate-600">{NEXT[answer]}</p> : null}
    </form>
  );
}
