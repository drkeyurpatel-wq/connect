'use client';

import { useEffect, useRef, useState } from 'react';
import { Search, UserRoundPlus, X } from 'lucide-react';
import { lookable, onlyDigits, type FoundPatient, type Look } from '@/lib/caller';
import { sexAge } from '@/lib/line';
import { KIND } from '@/lib/work';
import { Field, field } from './step-parts';
import { btn, Chip, cx, Face } from './ui';

const NONE: Look = { rows: [], total: 0 };
/** Known patients while the desk is typing: a name with age or town, a whole number, its last four digits, or a Health1 ID. */
export function useFind(typed: string, n = 8): { look: Look | null; busy: boolean; failed: boolean } {
  const q = lookable(typed); const [state, setState] = useState<{ q: string; look: Look | null; failed: boolean }>({ q: '', look: null, failed: false });
  useEffect(() => {
    if (!q) return; const stop = new AbortController();
    const t = setTimeout(() => { fetch(`/api/patients?${new URLSearchParams({ q, n: String(n) })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : Promise.reject(new Error('find')))).then((look: Look) => setState({ q, look, failed: false })).catch(() => { if (!stop.signal.aborted) setState({ q, look: NONE, failed: true }); }); }, 180);
    return () => { clearTimeout(t); stop.abort(); };
  }, [q, n]);
  return { look: q ? (state.q === q ? state.look : null) : null, busy: Boolean(q) && state.q !== q, failed: state.q === q && state.failed };
}

/** One patient who may be meant: who it is, and what is going on right now. */
export function FoundRow({ o, on, onPick }: { o: FoundPatient; on?: boolean; onPick: () => void }) {
  return (
    <button type="button" onClick={onPick} className={cx('flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-teal-50', on && 'bg-teal-50')}>
      <Face name={o.name} /><span className="min-w-0 flex-1"><span className="block truncate text-head"><b className="font-semibold" data-keep-words>{o.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[o.h1, o.mobile_masked, o.city].filter(Boolean).join(', ')}</span></span>
      {o.died_on ? <Chip><span>Has died</span></Chip> : o.now ? <span className="hidden w-40 shrink-0 text-right text-xs sm:block"><span className={cx('block truncate font-medium', o.now.late ? 'text-red-700' : 'text-slate-800')}>{KIND[o.now.kind] ?? o.now.stop}</span>{o.now.desk ? <span className="block truncate text-slate-600">{o.now.desk}</span> : null}</span> : null}{o.ticket ? <Chip tone="good"><span data-keep-words>{o.ticket}</span></Chip> : null}</button>
  );
}

/** The box to find the patient, with the ones who fit under it. Arrow keys move, Enter takes the marked one, or adds a new patient when nobody fits. */
export function FinderBox({ typed, onType, onPick, onNew, label = 'Mobile number, name or Health1 ID', add = 'New patient', autoFocus, more }: { typed: string; onType: (v: string) => void; onPick: (o: FoundPatient) => void; onNew?: () => void; label?: string; add?: string; autoFocus?: boolean; more?: React.ReactNode }) {
  const { look, busy, failed } = useFind(typed); const [mark, setMark] = useState(0); const box = useRef<HTMLInputElement>(null); const rows = look?.rows ?? []; const none = typed.trim() !== '' && look !== null && rows.length === 0; const digits = typed.replace(/\D/g, '');
  useEffect(() => setMark(0), [look]);
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMark((m) => Math.min(m + 1, rows.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setMark((m) => Math.max(m - 1, 0)); }
    else if (e.key === 'Enter' && typed.trim()) { e.preventDefault(); if (rows.length > 0) onPick(rows[Math.min(mark, rows.length - 1)]); else if (!busy) onNew?.(); } else if (e.key === 'Escape' && typed) { e.stopPropagation(); onType(''); }
  };
  return (
    <div>
      <div className="p-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex h-12 min-w-0 flex-1 basis-64 items-center gap-2 rounded-lg border-2 border-slate-300 bg-white px-3 focus-within:border-brand xl:h-[42px]"><Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
            <input ref={box} autoFocus={autoFocus} value={typed} onChange={(e) => onType(e.target.value)} onKeyDown={onKey} placeholder={label} aria-label={label} autoComplete="off" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-name shadow-none outline-none focus:!shadow-none" />
            {typed ? <button type="button" onClick={() => { onType(''); box.current?.focus(); }} aria-label="Clear the search" className="grid h-8 w-8 place-items-center rounded hover:bg-slate-100"><X className="h-4 w-4 text-slate-500" aria-hidden /></button> : null}</label>
          {onNew ? <button type="button" onClick={onNew} className={cx(btn(none ? 'main' : 'plain', 'md'), 'max-xl:h-12 xl:h-[42px]')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>{add}</span></button> : null}{more}
        </div>
        <p className="mt-1.5 text-xs text-slate-600" role="status">{failed ? <span className="font-medium text-red-700">The patients could not be looked up. Try again.</span> : busy ? <span>Looking</span> : none ? <span>Nobody on record fits.</span> : onlyDigits(typed) && digits.length > 4 && digits.length < 10 ? <span>Type all 10 digits, or only the last 4.</span> : look && look.total > rows.length ? <><span data-keep-words>{rows.length}</span> <span>of</span> <span data-keep-words>{look.total.toLocaleString('en-IN')}</span>. <span>Add the age or the town to a name.</span></> : <span className="max-md:hidden">A name with the age or the town finds one faster. Enter takes the first one.</span>}</p>
      </div>
      {rows.length > 0 ? <ul className="max-h-[22rem] divide-y divide-line overflow-y-auto border-t border-line">{rows.map((o, i) => <li key={o.person_id}><FoundRow o={o} on={mark === i} onPick={() => onPick(o)} /></li>)}</ul> : null}
    </div>
  );
}

export type NewPatient = { name: string; mobile: string; city: string; language: string; practice: boolean };
export const NOBODY: NewPatient = { name: '', mobile: '', city: '', language: 'gu', practice: false };
/** What was typed to look for somebody becomes the name or the number of the new patient. */
export const fromTyped = (typed: string): NewPatient => ({ ...NOBODY, ...(onlyDigits(typed) ? { mobile: typed.replace(/\D/g, '').slice(-10) } : { name: typed.trim() }) });
export const LANGUAGES: [string, string][] = [['gu', 'Gujarati'], ['hi', 'Hindi'], ['en', 'English']];

/** Name, number, town and language of somebody new. Whoever is on record with the same number is offered first: it may be the same person, or the family. */
export function NewPatientFields({ v, set, onKnown, need = true, children }: { v: NewPatient; set: (v: NewPatient) => void; onKnown: (o: FoundPatient) => void; need?: boolean; children?: React.ReactNode }) {
  const digits = v.mobile.replace(/\D/g, ''); const { look } = useFind(digits.length >= 10 ? digits.slice(-10) : ''); const known = look?.rows ?? []; const [nameFirst] = useState(digits.length >= 10);
  const put = (k: 'name' | 'mobile' | 'city') => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...v, [k]: e.target.value });
  return (
    <div className="grid gap-x-3 gap-y-3 p-3 sm:grid-cols-2 xl:grid-cols-4">
      <Field label="Mobile number"><input value={v.mobile} onChange={put('mobile')} type="tel" inputMode="numeric" autoComplete="off" autoFocus={!nameFirst} aria-required={need} className={field} /></Field>
      <Field label="Full name"><input value={v.name} onChange={put('name')} maxLength={120} autoComplete="off" autoFocus={nameFirst} aria-required={need} className={field} /></Field>
      <Field label="City or area"><input value={v.city} onChange={put('city')} maxLength={80} autoComplete="off" className={field} /></Field>
      <Field label="Speaks"><select value={v.language} onChange={(e) => set({ ...v, language: e.target.value })} className={field}>{LANGUAGES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
      {known.length > 0 ? <div className="rounded-md border border-amber-400 bg-amber-50 p-2.5 sm:col-span-2 xl:col-span-4" role="status"><p className="text-grid font-semibold">On record with this number. Is it one of them?</p><ul className="mt-1 divide-y divide-amber-200">{known.map((o) => <li key={o.person_id} className="flex items-center gap-2 py-1"><span className="min-w-0 flex-1 truncate text-grid" data-keep-words><b className="font-semibold">{o.name}</b>{[sexAge(o.age, o.sex), o.h1, o.city].filter(Boolean).map((x) => `, ${x}`).join('')}</span><button type="button" onClick={() => onKnown(o)} className={btn('main')}>Yes, this one</button></li>)}</ul><p className="mt-1 text-xs text-slate-700">If it is someone else in the family, carry on.</p></div> : null}
      {children}
    </div>
  );
}
