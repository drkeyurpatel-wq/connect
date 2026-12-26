'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Foot, Group } from '@/components/hq/Office';
import { Act, Field, Go, Pick } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
import { savePersonDetails, setPersonMobile, undoMerge, type PersonEditState } from '../actions';

const SEX: [string, string][] = [['female', 'Woman'], ['male', 'Man'], ['other', 'Other'], ['', 'Not known']]; const LANGS: [string, string][] = [['gu', 'Gujarati'], ['hi', 'Hindi'], ['en', 'English']];

/** Name, age, where the patient lives and the language of every message and call. */
export function DetailsForm({ personId, current, today, estimated }: { personId: string; current: Record<string, string>; today: string; estimated?: string }) {
  const [state, action] = useFormState<PersonEditState, FormData>(savePersonDetails, {}); const v = state.values ?? current; const [sex, setSex] = useState(v.gender ?? ''); const [lang, setLang] = useState(v.preferred_language || 'gu');
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="person" value={personId} />{estimated ? <input type="hidden" hidden name="estimated_dob" value={estimated} /> : null}
      <Group title="Who it is" cols={2}>
        <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} className={field} autoComplete="off" /></Field>
        <div><Field label="Date of birth"><input type="date" name="date_of_birth" max={today} defaultValue={v.date_of_birth ?? ''} className={field} /></Field>{estimated ? <p className="mt-1 text-xs text-slate-600">Only the age was told. Pick the date of birth if you know it now.</p> : null}</div>
        <Pick name="gender" label="Sex" options={SEX} value={sex} onPick={setSex} small />
        <Pick name="preferred_language" label="Speaks" options={LANGS} value={lang} onPick={setLang} small />
      </Group>
      <Group title="Where the patient lives">
        <Field label="Area"><input name="area" maxLength={80} defaultValue={v.area ?? ''} className={field} /></Field>
        <Field label="City"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={field} /></Field>
        <Field label="Pincode"><input name="pincode" inputMode="numeric" maxLength={6} defaultValue={v.pincode ?? ''} className={field} /></Field>
      </Group>
      <Foot save="Save the changes" error={state.error} done={state.saved}>Calls and messages use the language picked here.</Foot>
    </form>
  );
}

export function MobileForm({ personId }: { personId: string }) {
  const [said, setSaid] = useState(''); const [n, setN] = useState(0);
  return (
    <><Act<PersonEditState> key={n} action={setPersonMobile} fields={{ person: personId }} onDone={(s) => { setSaid(s.saved ?? 'Saved.'); setN((x) => x + 1); }} className="space-y-2.5">{(s) => <><Field label="New main number"><input name="mobile" required inputMode="numeric" defaultValue={s.values?.mobile ?? ''} className={field} autoComplete="off" /></Field><Go kind="plain">Change the number</Go></>}</Act>
      {said ? <p role="status" className="mt-2 text-grid font-medium text-emerald-800">{said}</p> : null}</>
  );
}

/** Takes two joined records apart again. */
export function UndoMergeForm({ logId, personId }: { logId: string; personId: string }) {
  const [open, setOpen] = useState(false); const [said, setSaid] = useState('');
  if (said) return <p role="status" className="mt-1.5 text-grid font-medium text-emerald-800">{said}</p>;
  if (!open) return <button type="button" onClick={() => setOpen(true)} className={cx(btn(), 'mt-1.5 max-lg:h-11')}>Take them apart again</button>;
  return (
    <Act<PersonEditState> action={undoMerge} fields={{ log: logId, person: personId }} onDone={(s) => setSaid(s.saved ?? 'Done.')} className="mt-2 space-y-2.5 rounded-md border border-amber-300 bg-amber-50 p-3">
      <p className="text-grid text-amber-950">The other record comes back, with everything that was moved from it.</p>
      <div className="flex flex-wrap gap-2"><Go wide={false}>Take them apart</Go><button type="button" onClick={() => setOpen(false)} className={btn('plain', 'md')}>Go back</button></div>
    </Act>
  );
}
