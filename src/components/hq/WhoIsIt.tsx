'use client';

import { useState, useTransition } from 'react';
import { Link2, Search } from 'lucide-react';
import { namePatient, type NamedMatch, type NameInput } from '@/app/(staff)/people/actions';
import type { FoundPatient } from '@/lib/caller';
import { sexAge } from '@/lib/line';
import { FinderBox, LANGUAGES, useFind } from './Finder';
import { Field, field } from './step-parts';
import { btn, cx } from './ui';

type One = { id: string; name: string; h1: string; more: string };
const SEX: [string, string][] = [['male', 'Man'], ['female', 'Woman'], ['other', 'Other']];
const one = (o: FoundPatient): One => ({ id: o.person_id, name: o.name, h1: o.h1, more: [sexAge(o.age, o.sex), o.mobile_masked, o.city].filter(Boolean).join(', ') });
const match = (m: NamedMatch): One => ({ id: m.person_id, name: m.name, h1: m.h1, more: [m.age === null ? null : String(m.age), m.mobile_masked].filter(Boolean).join(', ') });

/** A patient came in without a name: now it is known. Either the name and number are written down, or the patient turns out to be on record and both records become one. */
export function WhoIsIt({ person, onDone }: { person: { id: string; name: string; age: number | null; sex: string | null }; onDone: () => void }) {
  const [v, setV] = useState({ mobile: '', name: '', age: person.age === null ? '' : String(person.age), sex: person.sex ?? '', city: '', language: 'gu' }); const [find, setFind] = useState(false); const [typed, setTyped] = useState(''); const [same, setSame] = useState<One | null>(null); const [asked, setAsked] = useState<One[]>([]); const [error, setError] = useState<string | null>(null); const [busy, go] = useTransition();
  const digits = v.mobile.replace(/\D/g, ''); const known = (useFind(digits.length >= 10 ? digits.slice(-10) : '').look?.rows ?? []).filter((o) => o.person_id !== person.id && !o.died_on).map(one);
  const put = (k: 'mobile' | 'name' | 'age' | 'city') => (e: React.ChangeEvent<HTMLInputElement>) => { setV({ ...v, [k]: e.target.value }); setError(null); setAsked([]); };
  const save = (more: Partial<NameInput>) => go(async () => { setError(null); const r = await namePatient({ person: person.id, ...v, ...more }); if (r.ok) onDone(); else if (r.matches) setAsked(r.matches.map(match)); else setError(r.error ?? 'This could not be saved.'); });
  if (same) return (
    <Frame><p className="text-grid"><b className="font-semibold" data-keep-words>{person.name}</b> <span>is this patient on record:</span></p><Person o={same} />
      <p className="mt-2 text-xs text-slate-600">The stay, the tests and the papers move to this record. Only a manager can undo it.</p>{error ? <Wrong text={error} /> : null}
      <div className="mt-2 grid grid-cols-2 gap-1.5"><button type="button" onClick={() => { setSame(null); setError(null); }} className={cx(btn('plain', 'md'))}>Not sure</button><button type="button" disabled={busy} onClick={() => save({ same: same.id })} className={btn('main', 'md')}><Link2 className="h-4 w-4" aria-hidden /><span>{busy ? 'Saving' : 'Same person'}</span></button></div></Frame>);
  const offers = asked.length > 0 ? asked : known;
  return (
    <Frame>
      <form onSubmit={(e) => { e.preventDefault(); save({}); }} className="grid grid-cols-2 gap-2">
        <div className="col-span-2"><Field label="Mobile number, of the patient or the family"><input value={v.mobile} onChange={put('mobile')} type="tel" inputMode="numeric" autoComplete="off" className={field} /></Field></div>
        {offers.length > 0 ? <div role="status" className="col-span-2 rounded-md border border-amber-400 bg-amber-50 p-2"><p className="text-grid font-semibold">{asked.length > 0 ? 'This looks like somebody who is on record already' : 'On record with this number'}</p>{offers.map((o) => <div key={o.id} className="mt-1 flex items-center gap-2"><Person o={o} bare /><button type="button" onClick={() => setSame(o)} className={cx(btn('main'), 'shrink-0')}>Same person</button></div>)}
          {asked.length > 0 ? <button type="button" disabled={busy} onClick={() => save({ isNew: true })} className={cx(btn(), 'mt-2 w-full')}>No, somebody else: save as new</button> : null}</div> : null}
        <div className="col-span-2"><Field label="Full name"><input value={v.name} onChange={put('name')} maxLength={120} autoComplete="off" className={field} /></Field></div>
        <Field label="Age"><input value={v.age} onChange={put('age')} type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={field} /></Field><Field label="Man or woman"><select value={v.sex} onChange={(e) => setV({ ...v, sex: e.target.value })} className={field}><option value="">Not known</option>{SEX.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        <Field label="City or area"><input value={v.city} onChange={put('city')} maxLength={80} autoComplete="off" className={field} /></Field><Field label="Speaks"><select value={v.language} onChange={(e) => setV({ ...v, language: e.target.value })} className={field}>{LANGUAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
        {error ? <div className="col-span-2"><Wrong text={error} /></div> : null}
        <button type="submit" disabled={busy} className={cx(btn('main', 'md'), 'col-span-2 max-lg:h-11')}>{busy ? 'Saving' : 'Save the name'}</button>
      </form>
      {find ? <div className="-mx-3 mt-2 border-t border-line"><FinderBox typed={typed} onType={setTyped} onPick={(o) => setSame(one(o))} autoFocus label="Name, number or Health1 ID" /></div> : <button type="button" onClick={() => setFind(true)} className={cx(btn('quiet'), 'mt-2 w-full')}><Search className="h-4 w-4" aria-hidden /><span>On record already? Find the patient</span></button>}
    </Frame>
  );
}
const Frame = ({ children }: { children: React.ReactNode }) => <section aria-label="Find out who the patient is" className="border-b border-line p-3"><h3 className="mb-2 text-grid font-semibold">Who is it?</h3>{children}</section>;
const Wrong = ({ text }: { text: string }) => <p role="alert" className="mt-1 rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{text}</p>;
const Person = ({ o, bare }: { o: One; bare?: boolean }) => <p className={cx('min-w-0 flex-1 text-grid', !bare && 'mt-1.5 rounded-md bg-teal-50 px-2.5 py-2')} data-keep-words><b className="font-semibold">{o.name}</b><span className="block truncate text-xs text-slate-600">{[o.h1, o.more].filter(Boolean).join(', ')}</span></p>;
