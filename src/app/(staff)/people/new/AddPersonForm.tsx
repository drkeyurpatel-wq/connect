'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import Link from '@/components/shared/Link';
import { MobileField } from '@/components/line/KnownNumber';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { AFTER, type After } from '@/lib/after-adding';
import { addPerson, type AddPersonState } from '../actions';

const Label = ({ children }: { children: React.ReactNode }) => <span className="mb-1 block text-base font-semibold">{children}</span>;

/** A new patient record. The mobile number comes first, so someone already on record is found before a second record is made. */
export function AddPersonForm({ start, next }: { start: { name: string; mobile: string }; next?: After }) {
  const open = next ? AFTER[next].to : '/people/{id}'; const verb = next ? AFTER[next].verb : 'Open';
  const [state, action] = useFormState<AddPersonState, FormData>(addPerson, {});
  const v = state.values ?? {}; const matches = state.matches ?? [];
  const [sex, setSex] = useState(''); const [language, setLanguage] = useState('gu');
  return (
    <form action={action} className="mt-6 max-w-2xl space-y-5">
      {next ? <input type="hidden" hidden name="next" value={next} /> : null}
      <MobileField start={v.mobile ?? start.mobile} use={open} verb={verb} />
      <label className="block"><Label>Full name</Label><input name="full_name" required maxLength={120} defaultValue={v.full_name ?? start.name} autoComplete="off" className={fieldClass} /></label>
      <div className="flex flex-wrap items-end gap-x-6 gap-y-5">
        <label className="block"><Label>Age</Label><input name="age" type="number" inputMode="numeric" min={0} max={120} defaultValue={v.age} autoComplete="off" className={`${fieldClass} !w-28`} /></label>
        <OneOf name="gender" label="Man or woman" options={[{ value: 'male', label: 'Man' }, { value: 'female', label: 'Woman' }, { value: 'other', label: 'Other' }]} value={sex} onPick={setSex} />
      </div>
      <OneOf name="preferred_language" label="Which language do they speak?" options={[{ value: 'gu', label: 'Gujarati' }, { value: 'hi', label: 'Hindi' }, { value: 'en', label: 'English' }]} value={language} onPick={setLanguage} />
      <details className="text-base"><summary className="inline-flex min-h-11 cursor-pointer items-center font-medium text-teal-800">Date of birth, city, or practice record</summary>
        <div className="mt-2 space-y-5">
          <div className="grid gap-5 sm:grid-cols-2"><label className="block"><Label>Date of birth</Label><input name="date_of_birth" type="date" defaultValue={v.date_of_birth} className={fieldClass} /></label><label className="block"><Label>City or town</Label><input name="city" maxLength={80} defaultValue={v.city} className={fieldClass} /></label></div>
          <label className="flex min-h-12 items-center gap-3"><input type="checkbox" name="is_training" defaultChecked={v.is_training === 'on'} className="h-6 w-6 accent-teal-700" /><span>This is only for practice. It stays out of the reports.</span></label>
        </div></details>
      <Problem error={state.error} />
      {matches.length > 0 ? (
        <div role="alert" className="rounded-lg border-2 border-amber-400 bg-amber-50 p-4">
          <p className="text-lg font-semibold">This person may already be on record</p>
          <ul className="mt-2 space-y-2">{matches.map((m) => <li key={m.person_id} className="flex flex-wrap items-center gap-3"><span className="min-w-0 flex-1 text-lg font-semibold" data-keep-words>{m.full_name} <span className="text-base font-normal text-slate-700">{m.health1_id}</span></span><Link href={open.replace('{id}', m.person_id)} className={buttonClass('main')}>{verb}</Link></li>)}</ul>
          <div className="mt-4"><Save name="confirm_new" value="yes" kind="plain">This is someone else. Add them</Save></div>
        </div>
      ) : <Save wide>{next ? AFTER[next].save : 'Save the patient'}</Save>}
    </form>
  );
}
