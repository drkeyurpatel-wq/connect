'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import Link from '@/components/shared/Link';
import { ComingFields } from '@/components/hq/Coming';
import { RegisterFields } from '@/components/hq/RegisterFields';
import { Panel, PanelHead } from '@/components/hq/ui';
import { DayPick, Note, Problem, ReasonPick, Save, SlotPicker, WhenPick } from '@/components/line/pick';
import { Siren } from 'lucide-react';
import { AGAIN, EMERGENCY, NO_ANSWER, type Answer, type CardTest, type Doctor, type Reason } from '@/lib/answers';
import { saveCall, type DoState } from '../actions';

type Props = { task: string; centre: string; answers: Answer[]; reasons: Reason[]; doctors: Doctor[]; doctor: string | null; speciality: string | null; tests: CardTest[]; from: string | null; next: boolean; /** What an unhappy patient ticked. */ codes?: string[] };
const big = 'flex min-h-14 w-full items-center rounded-lg border border-slate-300 bg-white px-4 py-3 text-left text-lg font-semibold text-slate-900 hover:border-teal-700 hover:bg-teal-50 lg:min-h-11 lg:rounded-md lg:px-3 lg:py-2 lg:text-head';

/** What did the patient say? Large answers; picking one shows only what still has to be filled in for it. */
export function CallForm(p: Props) {
  const [picked, setPicked] = useState<Answer | null>(null);
  const [state, action] = useFormState<DoState, FormData>(saveCall, {});
  const button = (a: Answer) => (a.href ? <Link key={a.key} href={a.href} className={big}>{a.label}</Link> : <button key={a.key} type="button" onClick={() => setPicked(a)} className={big}>{a.label}</button>);
  if (!picked) return (
    <Panel><PanelHead title="What did the patient say?" /><div className="p-3">
      <div className="grid gap-2.5 lg:gap-1.5">{p.answers.map(button)}{p.answers.some((a) => a.key === EMERGENCY.key) ? null : <button type="button" onClick={() => setPicked(EMERGENCY)} className={`${big} gap-2.5 !border-red-300 !text-red-800 hover:!bg-red-50`}><Siren className="h-5 w-5 shrink-0" aria-hidden /><span>{EMERGENCY.label}</span></button>}</div>
      <p className="mt-5 text-base font-semibold text-slate-700 lg:mt-4 lg:text-xs lg:font-medium lg:text-slate-600">Could not finish the call?</p>
      <div className="mt-2 grid grid-cols-2 gap-2.5 lg:mt-1 lg:gap-1.5">{[NO_ANSWER, AGAIN].map(button)}</div>
    </div></Panel>
  );
  const has = (f: string) => picked.fields?.includes(f as never) ?? false;
  return (
    <Panel><form action={action} className="space-y-5 p-3 lg:space-y-4">
      <input type="hidden" hidden name="task_id" value={p.task} /><input type="hidden" hidden name="answer" value={picked.key} />
      <div className="flex min-h-12 items-center justify-between gap-3 rounded-md border-2 border-teal-700 bg-teal-50 pl-3 pr-1 xl:min-h-10">
        <span className="text-head font-semibold text-teal-900">{picked.label}</span>
        <button type="button" onClick={() => setPicked(null)} className="min-h-11 rounded-md px-3 text-grid font-medium text-teal-800 underline underline-offset-4 xl:min-h-8">Change</button>
      </div>
      {has('tests') ? <TestTicks tests={p.tests} /> : null}
      {has('slot') ? <SlotPicker centre={p.centre} doctors={p.doctors} doctor={p.doctor} speciality={p.speciality} from={p.from} /> : null}
      {has('on') && picked.day ? <DayPick label={picked.day.label} from={picked.day.from} /> : null}
      {has('at') ? <WhenPick /> : null}
      {has('reason') ? <ReasonPick reasons={p.reasons} /> : null}
      {has('report') ? <label className="flex min-h-11 items-center gap-2.5 text-head xl:min-h-8 xl:text-grid"><input type="checkbox" name="have_report" value="yes" className="h-5 w-5 accent-teal-700 xl:h-4 xl:w-4" /><span>We have the report already</span></label> : null}
      {has('grievance') ? <RegisterFields codes={p.codes ?? []} /> : null}
      {has('coming') ? <ComingFields what centre={p.centre} /> : <Note label={picked.note} />}
      <Problem error={state.error} />
      <div><Save wide>{p.next ? 'Save and go to the next call' : 'Save'}</Save><p className="mt-2 text-base text-slate-600 lg:text-xs">{picked.after}</p></div>
    </form></Panel>
  );
}

function TestTicks({ tests }: { tests: CardTest[] }) {
  return (
    <fieldset>
      <input type="hidden" hidden name="needs_tests" value="yes" />
      <legend className="mb-1 text-head font-semibold xl:text-grid">Which tests?</legend>
      {tests.map((t) => <label key={t.id} className="flex min-h-11 items-center gap-2.5 text-head xl:min-h-8 xl:text-grid"><input type="checkbox" name="tests" value={t.id} defaultChecked className="h-5 w-5 accent-teal-700 xl:h-4 xl:w-4" /><span data-keep-words>{t.name}</span></label>)}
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
