'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { Field, Pick } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
import { bmiOf, flagText } from '@/lib/camp';
import { screenPerson, type ScreenState } from './actions';

function Save() { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn('main', 'md'), 'w-full max-lg:h-12')}>{pending ? 'Saving' : 'Save, next person'}</button>; }
const SEX: [string, string][] = [['female', 'Woman'], ['male', 'Man'], ['other', 'Other']]; const SUGAR: [string, string][] = [['random', 'Random'], ['fasting', 'Fasting']];

/** One person at a time, readings only where they were taken, the result shown at once and the form cleared for the next person. */
export function ScreenForm({ campaignId, specialities }: { campaignId: string; specialities: { id: string; name: string }[] }) {
  const [state, action] = useFormState<ScreenState, FormData>(screenPerson, {}); const form = useRef<HTMLFormElement>(null); const [w, setW] = useState(''); const [h, setH] = useState(''); const [sex, setSex] = useState(''); const [sugar, setSugar] = useState('random'); const [seen, setSeen] = useState(false);
  useEffect(() => { if (state.result) { form.current?.reset(); setW(''); setH(''); setSex(''); setSugar('random'); setSeen(false); form.current?.querySelector<HTMLInputElement>('[name=full_name]')?.focus(); } }, [state.stamp, state.result]);
  const bmi = bmiOf(Number(w) || null, Number(h) || null); const r = seen ? null : state.result; const digits = cx(field, 'tabular-nums');
  return (
    <div className="space-y-3">
      {r ? (
        <div role="status" className={cx('rounded-md border px-3 py-2.5 text-grid', r.needs_doctor ? 'border-amber-300 bg-amber-50 text-amber-950' : 'border-emerald-300 bg-emerald-50 text-emerald-950')}>
          <p className="font-semibold"><span data-keep-words>{r.name}</span> <span className="font-normal" data-keep-words>{r.health1_id}{r.bmi ? `, BMI ${r.bmi}` : ''}</span></p>
          {r.flags.length ? <ul className="mt-1 list-disc pl-5">{r.flags.map((f) => <li key={f}>{flagText(f)}</li>)}</ul> : <p className="mt-0.5">The readings are in the normal range.</p>}
          <p className="mt-1 font-medium">{r.needs_doctor ? 'Advise a visit to the doctor. The call centre will call.' : 'Nothing more to do.'}</p>
        </div>) : null}
      <form ref={form} action={action} onInput={() => { if (state.result && !seen) setSeen(true); }} className="space-y-3">
        <input type="hidden" hidden name="campaign_id" value={campaignId} />
        <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} className={field} autoComplete="off" /></Field>
        <div className="grid grid-cols-[minmax(0,1fr)_5rem] gap-3"><Field label="Mobile"><input name="mobile" required inputMode="tel" maxLength={14} className={digits} autoComplete="off" /></Field><Field label="Age"><input name="age_years" inputMode="numeric" maxLength={3} className={digits} /></Field></div>
        <Pick name="gender" label="Sex" options={SEX} value={sex} onPick={setSex} small />
        <fieldset className="grid grid-cols-2 gap-x-3 gap-y-3 border-t border-line pt-3"><legend className="sr-only">Readings</legend>
          <Field label="BP, upper"><input name="bp_systolic" inputMode="numeric" maxLength={3} placeholder="130" className={digits} /></Field><Field label="BP, lower"><input name="bp_diastolic" inputMode="numeric" maxLength={3} placeholder="85" className={digits} /></Field>
          <div className="col-span-2 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-3"><Field label="Sugar (mg/dL)"><input name="sugar_mg_dl" inputMode="numeric" maxLength={3} className={digits} /></Field><Pick name="sugar_kind" label="Taken" options={SUGAR} value={sugar} onPick={setSugar} small /></div>
          <Field label="Weight (kg)"><input name="weight_kg" inputMode="decimal" maxLength={5} value={w} onChange={(e) => setW(e.target.value)} className={digits} /></Field><Field label="Height (cm)"><input name="height_cm" inputMode="decimal" maxLength={5} value={h} onChange={(e) => setH(e.target.value)} className={digits} /></Field>
          <Field label="Oxygen (%)"><input name="spo2" inputMode="numeric" maxLength={3} className={digits} /></Field><p className="self-end pb-2 text-grid text-slate-700">{bmi ? <>BMI <b className={cx('font-semibold tabular-nums', bmi >= 30 && 'text-amber-800')} data-keep-words>{bmi}</b></> : null}</p>
        </fieldset>
        <Field label="What troubles the person?"><input name="complaint" maxLength={300} placeholder="For example: knee pain for a year" className={field} /></Field>
        <Field label="Should see a doctor of"><select name="refer_speciality_id" defaultValue="" className={field}><option value="">Nobody</option>{specialities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        {state.error ? <p role="alert" className="text-grid font-medium text-red-800">{state.error}</p> : null}
        <Save />
      </form>
    </div>
  );
}
