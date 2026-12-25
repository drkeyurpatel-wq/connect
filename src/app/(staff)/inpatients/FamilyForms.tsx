'use client';

import { useEffect, useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import { Polish } from '@/components/hq/Polish';
import { FAMILY_KIND, STAFF_KINDS } from '@/lib/family';
import { addFamily, makeFamilyLink, postFamilyUpdate, stopFamily, type FamilyState } from './family-actions';

const LANGUAGES = [{ value: 'gu', label: 'ગુજરાતી' }, { value: 'hi', label: 'हिंदी' }, { value: 'en', label: 'English' }];
const Said = ({ s }: { s: FamilyState }) => (s.error ? <Problem error={s.error} /> : s.saved ? <p role="status" className="rounded-lg bg-teal-50 px-3 py-2.5 text-base font-medium text-teal-900">{s.saved}</p> : null);
const Stay = ({ id }: { id: string }) => <input type="hidden" hidden name="stay" value={id} />;

/** Tells the family how the patient is. They read it on their own phone, in their language. */
export function PostUpdateForm({ stayId, personId }: { stayId: string; personId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(postFamilyUpdate, {}); const [kind, setKind] = useState('daily'); const [note, setNote] = useState(''); useEffect(() => { if (s.stamp) setNote(''); }, [s.stamp]);
  return (
    <form key={s.stamp} action={action} className="space-y-4">
      <Stay id={stayId} />
      <OneOf name="kind" label="What is it about?" options={STAFF_KINDS.map((k) => ({ value: k, label: FAMILY_KIND[k].en }))} value={kind} onPick={setKind} />
      <label className="block"><span className="mb-1 block text-base font-semibold">What do we tell the family?</span><textarea name="note" required minLength={5} maxLength={500} rows={3} value={note} onChange={(e) => setNote(e.target.value)} className={`${fieldClass} py-2.5`} /></label>
      <Polish person={personId} text={note} onText={(t) => setNote(t.slice(0, 500))} big />
      <p className="text-base text-slate-600">Plain words. No medicine names and no reports.</p>
      <Said s={s} /><Save>Send to the family</Save>
    </form>
  );
}

export function AddFamilyForm({ stayId }: { stayId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(addFamily, {}); const [lang, setLang] = useState('gu');
  return (
    <form key={s.stamp} action={action} className="space-y-4">
      <Stay id={stayId} />
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="mb-1 block text-base font-semibold">Name</span><input name="name" required minLength={2} maxLength={80} autoComplete="off" className={fieldClass} /></label>
        <label className="block"><span className="mb-1 block text-base font-semibold">Mobile</span><input name="mobile" required inputMode="tel" maxLength={16} autoComplete="off" className={fieldClass} /></label>
        <label className="block"><span className="mb-1 block text-base font-semibold">Who are they to the patient?</span><input name="relation" required minLength={2} maxLength={40} autoComplete="off" className={fieldClass} /></label>
      </div>
      <OneOf name="language" label="Which language do they read?" options={LANGUAGES} value={lang} onPick={setLang} />
      <Said s={s} /><Save>Add</Save>
    </form>
  );
}

export function StopFamilyButton({ stayId, contactId }: { stayId: string; contactId: string }) {
  const [s, action] = useFormState<FamilyState, FormData>(stopFamily, {});
  return <form action={action}><Stay id={stayId} /><input type="hidden" hidden name="contact" value={contactId} /><Save kind="plain">Stop</Save><Problem error={s.error} /></form>;
}

export function FamilyLinkForm({ stayId, hasLink }: { stayId: string; hasLink: boolean }) {
  const [s, action] = useFormState<FamilyState, FormData>(makeFamilyLink, {}); const [lang, setLang] = useState('gu');
  return (
    <form action={action} className="space-y-4">
      <Stay id={stayId} />
      <OneOf name="language" label="Which language do they read?" options={LANGUAGES} value={lang} onPick={setLang} />
      <Said s={s} />
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr}>Send this now, or let the family scan it. It is shown only once, and works until three days after going home.</ShowOnce>
        : <><Save kind="plain">{hasLink ? 'Make a new link' : 'Make the link'}</Save>{hasLink ? <p className="text-base text-slate-600">The old link then stops.</p> : null}</>}
    </form>
  );
}
