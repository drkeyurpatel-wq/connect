'use client';

import { useState } from 'react';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { cx, field } from '@/components/hq/ui';
import { recordSurvey, type SurveyState } from './actions';

type Option = { value: string; label: string };
const SCORES = Array.from({ length: 11 }, (_, n) => n); const toneOf = (n: number) => (n <= 6 ? 'border-red-700 bg-red-700' : n <= 8 ? 'border-amber-600 bg-amber-600' : 'border-emerald-700 bg-emerald-700');

/** One mark from 0 to 10, what it is about, and the patient's own words. */
export function SurveyForm({ admissionId, followupId, tags }: { admissionId: string; followupId: string; tags: Option[] }) {
  const [score, setScore] = useState<number | null>(null); const [on, setOn] = useState<string[]>([]);
  return (
    <Act<SurveyState> action={recordSurvey} fields={{ admission_id: admissionId, followup_id: followupId }} className="space-y-4">
      <fieldset><legend className="text-head font-semibold">Would you tell family and friends to come to Health1?</legend><p className="mb-2 text-xs text-slate-600">0 is never, 10 is certainly.</p>
        <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-11">{SCORES.map((n) => <label key={n} className={cx('relative flex h-11 cursor-pointer items-center justify-center rounded-md border text-head font-semibold tabular-nums has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-teal-700 lg:!h-9', score === n ? cx('text-white', toneOf(n)) : 'border-slate-300 bg-white hover:border-teal-700')}><input type="radio" name="score" value={n} required checked={score === n} onChange={() => setScore(n)} className="absolute inset-0 h-full w-full cursor-pointer opacity-0" /><span data-keep-words>{n}</span></label>)}</div></fieldset>
      <fieldset><legend className="text-head font-semibold">What is it about?</legend><p className="mb-2 text-xs text-slate-600">Tick all that fit.</p>{on.map((t) => <input key={t} type="hidden" hidden name="tags" value={t} />)}
        <div className="flex flex-wrap gap-1.5">{tags.map((t) => { const is = on.includes(t.value); return <button key={t.value} type="button" aria-pressed={is} onClick={() => setOn((o) => (is ? o.filter((x) => x !== t.value) : [...o, t.value]))} className={cx('h-11 rounded-md border px-3 text-grid font-medium', is ? 'border-teal-700 bg-teal-50 text-teal-900 ring-1 ring-teal-700' : 'border-slate-300 bg-white hover:border-teal-700')}>{t.label}</button>; })}</div></fieldset>
      <Field label="In the patient’s own words, if anything was said"><textarea name="comment" maxLength={1000} rows={3} className={cx(field, '!h-auto py-2')} /></Field>
      <Go>Save the feedback</Go>
    </Act>
  );
}
