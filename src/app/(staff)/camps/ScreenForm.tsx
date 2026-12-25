'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { bmiOf, flagText } from '@/lib/camp';
import { screenPerson, type ScreenState } from './actions';

const field = 'mt-1 h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base';
function Save() {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-14 w-full rounded-xl bg-brand px-4 text-lg font-semibold text-brand-fg disabled:opacity-60">{pending ? 'Saving…' : 'Save and screen the next person'}</button>;
}

/** Phone-first: one person at a time, readings optional, the result shown at once and the form cleared for the next person. */
export function ScreenForm({ campaignId, specialities }: { campaignId: string; specialities: { id: string; name: string }[] }) {
  const [state, action] = useFormState<ScreenState, FormData>(screenPerson, {});
  const form = useRef<HTMLFormElement>(null);
  const [w, setW] = useState(''); const [h, setH] = useState('');
  useEffect(() => { if (state.result) { form.current?.reset(); setW(''); setH(''); } }, [state.stamp, state.result]);
  const bmi = bmiOf(Number(w) || null, Number(h) || null);
  return (
    <div className="space-y-4">
      {state.result ? (
        <div role="status" className={`rounded-xl border p-4 ${state.result.needs_doctor ? 'border-amber-300 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`}>
          <p className="text-base font-semibold">{state.result.name} · {state.result.health1_id}</p>
          {state.result.flags.length ? <ul className="mt-1 list-disc pl-5 text-base">{state.result.flags.map((f) => <li key={f}>{flagText(f)}</li>)}</ul> : <p className="text-base">Readings are in the normal range{state.result.needs_doctor ? '; referred to a doctor for the complaint' : ''}.</p>}
          {state.result.bmi ? <p className="text-sm">BMI {state.result.bmi}</p> : null}
          <p className="mt-1 text-sm">{state.result.needs_doctor ? 'Advise a visit to the doctor. The call centre has an enquiry to follow up.' : 'No follow-up needed.'}</p>
        </div>
      ) : null}
      <form ref={form} action={action} className="space-y-3">
        <input type="hidden" hidden name="campaign_id" value={campaignId} />
        <label className="block text-sm font-medium">Name<input name="full_name" required minLength={2} maxLength={120} className={field} /></label>
        <label className="block text-sm font-medium">Mobile<input name="mobile" required inputMode="tel" maxLength={14} className={field} /></label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Age<input name="age_years" inputMode="numeric" maxLength={3} className={field} /></label>
          <label className="block text-sm font-medium">Sex
            <select name="gender" defaultValue="" className={field}><option value="">—</option><option value="female">Female</option><option value="male">Male</option><option value="other">Other</option></select>
          </label>
        </div>
        <fieldset className="grid grid-cols-2 gap-3">
          <legend className="col-span-2 text-sm font-medium">BP (mmHg)</legend>
          <input name="bp_systolic" inputMode="numeric" maxLength={3} placeholder="Upper, e.g. 130" aria-label="BP upper" className={field} />
          <input name="bp_diastolic" inputMode="numeric" maxLength={3} placeholder="Lower, e.g. 85" aria-label="BP lower" className={field} />
        </fieldset>
        <div className="grid grid-cols-2 gap-3">
          <label className="block text-sm font-medium">Sugar (mg/dL)<input name="sugar_mg_dl" inputMode="numeric" maxLength={3} className={field} /></label>
          <label className="block text-sm font-medium">Taken
            <select name="sugar_kind" defaultValue="random" className={field}><option value="random">Random</option><option value="fasting">Fasting</option></select>
          </label>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <label className="block text-sm font-medium">Weight (kg)<input name="weight_kg" inputMode="decimal" maxLength={5} value={w} onChange={(e) => setW(e.target.value)} className={field} /></label>
          <label className="block text-sm font-medium">Height (cm)<input name="height_cm" inputMode="decimal" maxLength={5} value={h} onChange={(e) => setH(e.target.value)} className={field} /></label>
          <label className="block text-sm font-medium">Oxygen (%)<input name="spo2" inputMode="numeric" maxLength={3} className={field} /></label>
        </div>
        {bmi ? <p className="text-sm text-slate-700">BMI {bmi}{bmi >= 30 ? ' (30 or more)' : ''}</p> : null}
        <label className="block text-sm font-medium">Main complaint<input name="complaint" maxLength={300} placeholder="For example: knee pain for a year" className={field} /></label>
        <label className="block text-sm font-medium">Should see a doctor for
          <select name="refer_speciality_id" defaultValue="" className={field}>
            <option value="">No referral</option>
            {specialities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </label>
        {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
        <Save />
      </form>
    </div>
  );
}
