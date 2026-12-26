'use client';

import { useState } from 'react';
import { Act, Field, field, Go, Pick } from '@/components/hq/step-parts';
import { cx } from '@/components/hq/ui';
import { plain } from '@/lib/line';
import { OPINION_SOURCE } from '@/lib/opinion';
import { addOpinion } from './actions';

/** A new request: the question in the patient's words. Speciality and doctor may be left to the coordinator. */
export function NewOpinionForm({ personId, centreId, doctors, specialities }: { personId: string; centreId: string; doctors: { id: string; name: string; speciality_id: string | null }[]; specialities: { id: string; name: string }[] }) {
  const [sp, setSp] = useState(''); const [source, setSource] = useState('desk'); const some = sp ? doctors.filter((d) => d.speciality_id === sp) : doctors; const big = cx(field, 'h-auto py-2 xl:h-auto');
  return (
    <Act action={addOpinion} fields={{ person_id: personId, centre_id: centreId }} className="space-y-3 p-3">
      <Field label="The patient's question"><textarea name="question" required minLength={10} maxLength={2000} rows={3} placeholder="For example: another hospital advised a knee replacement. Is an operation needed now?" className={big} /></Field>
      <Field label="What they were told elsewhere, if they know"><textarea name="current_advice" maxLength={1000} rows={2} className={big} /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Speciality"><select name="speciality_id" value={sp} onChange={(e) => setSp(e.target.value)} className={field}><option value="">Not sure</option>{specialities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
        <Field label="Doctor"><select key={sp} name="consultant_id" defaultValue="" className={field}><option value="">The coordinator chooses</option>{some.map((d) => <option key={d.id} value={d.id}>{plain(d.name)}</option>)}</select></Field>
      </div>
      <Pick name="source" label="How did it come in?" options={Object.entries(OPINION_SOURCE)} value={source} onPick={setSource} small />
      <Go>Save the request</Go><p className="text-xs text-slate-600">Next: add the patient&apos;s reports, so the doctor can read them.</p>
    </Act>
  );
}
