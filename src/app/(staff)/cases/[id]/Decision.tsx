'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { DayPick, Note, ReasonPick } from '@/components/line/pick';
import { Go } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import type { Reason } from '@/lib/answers';
import { saveDecision, type CaseState } from '../actions';

type Answer = 'date' | 'thinking' | 'comparing' | 'lost' | 'talk';
const WORD: Record<Answer, string> = { date: 'Fix the admission date', thinking: 'Still thinking', comparing: 'Asking other hospitals', lost: 'Not going ahead', talk: 'Only write down what was said' };
const NEXT: Partial<Record<Answer, string>> = { date: 'Every desk then gets its part of the papers.', thinking: 'We keep calling.', comparing: 'We keep calling.', lost: 'We stop calling. The reason goes to the report.' };

/** What did the patient or family decide? The same answers as on a call, for a talk at the desk. */
export function Decision({ id, dated, reasons, onDone }: { id: string; dated: boolean; reasons: Reason[]; onDone: () => void }) {
  const [answer, setAnswer] = useState<Answer | null>(null); const [state, action] = useFormState<CaseState, FormData>(saveDecision, {}); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (state.stamp && !state.error) { setAnswer(null); done.current(); } }, [state.stamp, state.error]);
  const label = (a: Answer) => (a === 'date' && dated ? 'Change the admission date' : WORD[a]); const big = 'flex min-h-11 w-full items-center rounded-md border border-slate-300 bg-white px-3 text-left text-head font-semibold hover:border-brand hover:bg-teal-50 xl:min-h-9 xl:text-grid';
  if (!answer) return (
    <div className="grid gap-1.5">{(['date', 'thinking', 'comparing', 'lost', 'talk'] as const).filter((a) => !dated || a === 'date' || a === 'lost' || a === 'talk').map((a) => <button key={a} type="button" onClick={() => setAnswer(a)} className={big}>{label(a)}</button>)}</div>
  );
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="case_id" value={id} /><input type="hidden" hidden name="answer" value={answer} />
      <div className="flex items-center justify-between gap-2 rounded-md border border-brand bg-teal-50 pl-3 pr-1"><span className="py-2 text-head font-semibold text-teal-900">{label(answer)}</span><button type="button" onClick={() => setAnswer(null)} className={cx(btn('quiet'), 'h-7')}>Change</button></div>
      {answer === 'date' ? <DayPick label="Which day?" /> : answer === 'lost' ? <ReasonPick reasons={reasons} /> : null}
      {answer === 'date' ? null : <Note big={answer === 'talk'} label={answer === 'talk' ? 'What was said?' : undefined} />}
      {state.error ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}
      <Go>Save</Go>{NEXT[answer] ? <p className="text-xs text-slate-600">{NEXT[answer]}</p> : null}
    </form>
  );
}
