'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import Link from '@/components/shared/Link';
import { ComingFields } from '@/components/hq/Coming';
import { DayPick, Note, Problem, ReasonPick, Save, SlotPicker, WhenPick } from '@/components/line/pick';
import { Siren } from 'lucide-react';
import { AGAIN, EMERGENCY, NO_ANSWER, type Answer, type CardTest, type Doctor, type Reason } from '@/lib/answers';
import { saveCall, type DoState } from '../actions';

type Props = { task: string; centre: string; answers: Answer[]; reasons: Reason[]; doctors: Doctor[]; doctor: string | null; speciality: string | null; tests: CardTest[]; from: string | null; next: boolean };
const big = 'flex min-h-14 w-full items-center rounded-lg border border-slate-300 bg-white px-4 py-3 text-left text-lg font-semibold text-slate-900 hover:border-teal-700 hover:bg-teal-50';

/** What did the patient say? Large answers; picking one shows only what still has to be filled in for it. */
export function CallForm(p: Props) {
  const [picked, setPicked] = useState<Answer | null>(null);
  const [state, action] = useFormState<DoState, FormData>(saveCall, {});
  const button = (a: Answer) => (a.href ? <Link key={a.key} href={a.href} className={big}>{a.label}</Link> : <button key={a.key} type="button" onClick={() => setPicked(a)} className={big}>{a.label}</button>);
  if (!picked) return (
    <div>
      <h2 className="text-xl font-bold">What did the patient say?</h2>
      <div className="mt-3 grid gap-2.5">{p.answers.map(button)}{p.answers.some((a) => a.key === EMERGENCY.key) ? null : <button type="button" onClick={() => setPicked(EMERGENCY)} className={`${big} gap-2.5 !border-red-300 !text-red-800 hover:!bg-red-50`}><Siren className="h-5 w-5 shrink-0" aria-hidden /><span>{EMERGENCY.label}</span></button>}</div>
      <h2 className="mt-6 text-base font-semibold text-slate-700">Could not finish the call?</h2>
      <div className="mt-2 grid grid-cols-2 gap-2.5">{[NO_ANSWER, AGAIN].map(button)}</div>
    </div>
  );
  const has = (f: string) => picked.fields?.includes(f as never) ?? false;
  return (
    <form action={action} className="space-y-5">
      <input type="hidden" hidden name="task_id" value={p.task} /><input type="hidden" hidden name="answer" value={picked.key} />
      <div className="flex min-h-14 items-center justify-between gap-3 rounded-lg border-2 border-teal-700 bg-teal-50 pl-4 pr-1.5">
        <span className="text-lg font-semibold text-teal-900">{picked.label}</span>
        <button type="button" onClick={() => setPicked(null)} className="min-h-12 rounded-lg px-3 text-base font-medium text-teal-800 underline underline-offset-4">Change</button>
      </div>
      {has('tests') ? <TestTicks tests={p.tests} /> : null}
      {has('slot') ? <SlotPicker centre={p.centre} doctors={p.doctors} doctor={p.doctor} speciality={p.speciality} from={p.from} /> : null}
      {has('on') && picked.day ? <DayPick label={picked.day.label} from={picked.day.from} /> : null}
      {has('at') ? <WhenPick /> : null}
      {has('reason') ? <ReasonPick reasons={p.reasons} /> : null}
      {has('report') ? <label className="flex min-h-12 items-center gap-3 text-base"><input type="checkbox" name="have_report" value="yes" className="h-6 w-6 accent-teal-700" /><span>We have the report already</span></label> : null}
      {has('coming') ? <ComingFields what centre={p.centre} /> : <Note label={picked.note} />}
      <Problem error={state.error} />
      <div><Save wide>{p.next ? 'Save and go to the next call' : 'Save'}</Save><p className="mt-2 text-base text-slate-600">{picked.after}</p></div>
    </form>
  );
}

function TestTicks({ tests }: { tests: CardTest[] }) {
  return (
    <fieldset>
      <input type="hidden" hidden name="needs_tests" value="yes" />
      <legend className="mb-1 text-base font-semibold">Which tests?</legend>
      {tests.map((t) => <label key={t.id} className="flex min-h-12 items-center gap-3 text-base"><input type="checkbox" name="tests" value={t.id} defaultChecked className="h-6 w-6 accent-teal-700" /><span data-keep-words>{t.name}</span></label>)}
    </fieldset>
  );
}

/** A question from another desk, or a piece of work that only needs a note. */
export function NoteForm({ task, answer, label, button }: { task: string; answer: 'reply' | 'done'; label: string; button: string }) {
  const [state, action] = useFormState<DoState, FormData>(saveCall, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="task_id" value={task} /><input type="hidden" hidden name="answer" value={answer} /><input type="hidden" hidden name="stay" value="yes" />
      <Note label={label} big /><Problem error={state.error} /><Save wide>{button}</Save>
    </form>
  );
}
