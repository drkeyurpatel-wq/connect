'use client';

import { useMemo, useState } from 'react';
import { useFormState } from 'react-dom';
import { useFind } from '@/components/hq/Finder';
import { Field, field, Go, Pick } from '@/components/hq/step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from '@/components/hq/ui';
import Link from '@/components/shared/Link';
import { AFTER, type After } from '@/lib/after-adding';
import type { FoundPatient } from '@/lib/caller';
import { sexAge } from '@/lib/line';
import { addPerson, type AddPersonState } from '../actions';

const SEX: [string, string][] = [['male', 'Man'], ['female', 'Woman'], ['other', 'Other']]; const SPEAKS: [string, string][] = [['gu', 'Gujarati'], ['hi', 'Hindi'], ['en', 'English']];
const years = (day: string): number | null => { const t = Date.parse(day); return Number.isNaN(t) ? null : Math.floor((Date.now() - t) / 31_557_600_000); };

/** A new patient. Beside the form stands whoever is on record with this number or a like name, so that nobody gets a second record. */
export function AddPersonForm({ start, next }: { start: { name: string; mobile: string }; next?: After }) {
  const [state, action] = useFormState<AddPersonState, FormData>(addPerson, {}); const [v, setV] = useState({ name: start.name, mobile: start.mobile, age: '', born: '', sex: '', city: '', speaks: 'gu', practice: false }); const [day, setDay] = useState(false);
  const digits = v.mobile.replace(/\D/g, ''); const number = useFind(digits.length >= 10 ? digits.slice(-10) : ''); const name = v.name.trim(); const like = useFind(name.length >= 5 && /\s\S{2,}/.test(name) ? name : '', 6);
  const same = number.look?.rows ?? []; const ids = new Set(same.map((o) => o.person_id)); const age = day ? years(v.born) : v.age ? Number(v.age) : null;
  // A like name counts only when the age does not speak against it.
  const names = useMemo(() => (like.look?.rows ?? []).filter((o) => !ids.has(o.person_id) && (age === null || o.age === null || Math.abs(o.age - age) <= 6)), [like.look, age]); // eslint-disable-line react-hooks/exhaustive-deps
  const to = (id: string) => (next ? AFTER[next].to.replace('{id}', id) : `/people/${id}`); const put = (k: 'name' | 'mobile' | 'age' | 'born' | 'city') => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }); const matches = state.matches ?? [];
  return (
    <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_23rem]">
      <Panel><form action={action} className="space-y-4 p-3">
        {next ? <input type="hidden" hidden name="next" value={next} /> : null}
        <div className="grid gap-x-3 gap-y-3 sm:grid-cols-2">
          <Field label="Mobile number"><input name="mobile" value={v.mobile} onChange={put('mobile')} type="tel" inputMode="numeric" autoComplete="off" required autoFocus={!start.mobile} className={field} /></Field>
          <Field label="Full name"><input name="full_name" value={v.name} onChange={put('name')} maxLength={120} autoComplete="off" required autoFocus={Boolean(start.mobile)} className={field} /></Field>
          <div className="flex items-end gap-2">{day ? <Field label="Date of birth"><input name="date_of_birth" value={v.born} onChange={put('born')} type="date" max={new Date().toISOString().slice(0, 10)} className={field} /></Field> : <Field label="Age"><input name="age" value={v.age} onChange={put('age')} type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={cx(field, '!w-24')} /></Field>}
            <button type="button" onClick={() => setDay(!day)} className={cx(btn('quiet'), 'max-lg:h-11')}>{day ? 'Only the age is known' : 'Date of birth is known'}</button></div>
          <Pick name="gender" label="Man or woman" options={SEX} value={v.sex} onPick={(x) => setV({ ...v, sex: x })} small />
          <Field label="City or area"><input name="city" value={v.city} onChange={put('city')} maxLength={80} autoComplete="off" className={field} /></Field>
          <Pick name="preferred_language" label="Speaks" options={SPEAKS} value={v.speaks} onPick={(x) => setV({ ...v, speaks: x })} small />
        </div>
        <label className="flex min-h-9 items-center gap-2 text-grid text-slate-700"><input type="checkbox" name="is_training" checked={v.practice} onChange={(e) => setV({ ...v, practice: e.target.checked })} className="h-4 w-4 accent-teal-700" /><span>Only for practice, stays out of the reports</span></label>
        {state.error ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{state.error}</p> : null}
        {matches.length > 0 ? (
          <div role="alert" className="rounded-md border border-amber-400 bg-amber-50 p-3"><p className="text-head font-semibold">This looks like somebody who is on record already</p>
            <ul className="mt-1.5 divide-y divide-amber-200">{matches.map((m) => <li key={m.person_id} className="flex flex-wrap items-center gap-2 py-1.5"><span className="min-w-0 flex-1 text-grid" data-keep-words><b className="font-semibold">{m.full_name}</b>, {[m.health1_id, m.mobile_masked].filter(Boolean).join(', ')}</span><Link href={to(m.person_id)} className={btn('main', 'md')}>Yes, this one</Link></li>)}</ul>
            <button type="submit" name="confirm_new" value="yes" className={cx(btn('plain', 'md'), 'mt-2')}>No, somebody else: save as new</button></div>
        ) : <div className="flex justify-end border-t border-line pt-3"><Go wide={false}>{next ? AFTER[next].save : 'Save the patient'}</Go></div>}
      </form></Panel>
      <Panel><PanelHead title="Is the patient on record?" note={number.busy || like.busy ? 'Looking' : undefined} />
        {same.length === 0 && names.length === 0 ? <p className="px-3 py-6 text-grid text-slate-600">{digits.length >= 10 && number.look ? 'Nobody is on record with this number.' : 'Whoever is on record with this number or a like name appears here.'}</p> : null}
        {same.length > 0 ? <Group title="With this number" note="A family may share one number." rows={same} to={to} /> : null}{names.length > 0 ? <Group title="With a like name" rows={names} to={to} /> : null}
      </Panel>
    </div>
  );
}

function Group({ title, note, rows, to }: { title: string; note?: string; rows: FoundPatient[]; to: (id: string) => string }) {
  return (
    <section><h3 className="border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">{title}{note ? <span className="ml-1.5 font-normal text-slate-600">{note}</span> : null}</h3>
      <ul className="divide-y divide-line">{rows.map((o) => <li key={o.person_id} className="flex items-center gap-2.5 px-3 py-2"><Face name={o.name} /><span className="min-w-0 flex-1"><span className="block truncate text-grid"><b className="font-semibold" data-keep-words>{o.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[o.h1, o.mobile_masked, o.city].filter(Boolean).join(', ')}</span></span>
        {o.died_on ? <Chip>Has died</Chip> : <Link href={to(o.person_id)} className={cx(btn(), 'shrink-0 max-lg:h-11')}>This one</Link>}</li>)}</ul></section>
  );
}
