'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { BrainCircuit, Check, CircleHelp, Search, X } from 'lucide-react';
import { admitNow, type Admitted, type AdmitInput } from '@/app/(staff)/beds/actions';
import Link from '@/components/shared/Link';
import type { Aside } from '@/lib/aside';
import { phoneText } from '@/lib/answers';
import { suggest, type FoundPatient } from '@/lib/caller';
import type { OnTheWay } from '@/lib/coming';
import { byWard, doctorsInOrder, type DirectData, type FreeBed } from '@/lib/direct';
import { clock } from '@/lib/due';
import { place, plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { AlsoOpen } from './AlsoOpen';
import { CameBy, ComingList } from './Coming';
import { FinderBox, fromTyped, useFind } from './Finder';
import { HereBar } from './Here';
import { useLive } from './live';
import { Field, field } from './step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type Who = { kind: 'known'; id: string; name: string } | { kind: 'new' } | { kind: 'unknown' } | null;
type New = { name: string; mobile: string; age: string; sex: string; practice: boolean };
const NEW: New = { name: '', mobile: '', age: '', sex: '', practice: false }; const SEX: [string, string][] = [['male', 'Man'], ['female', 'Woman'], ['other', 'Other']]; const UNKNOWN: Record<string, string> = { male: 'Unknown man', female: 'Unknown woman' };
const picked = '!border-brand !bg-brand !text-white';

/** An emergency, or a patient the doctor sends straight in: who it is (or nobody knows), what happened, the doctor and the bed on one screen. Papers follow when the patient lies in bed. */
export function Emergency({ first, known, coming }: { first: DirectData; known: { id: string; name: string } | null; /** The announcement this page was opened for. */ coming?: string | null }) {
  const told = first.coming.find((x) => x.id === coming) ?? null;
  const router = useRouter(); const { data: d, load, stale } = useLive<DirectData>(`/api/board?what=direct&centre=${first.centre}`, first, 20);
  const [typed, setTyped] = useState(''); const [who, setWho] = useState<Who>(told ? { kind: 'known', id: told.pid, name: told.name } : known ? { kind: 'known', ...known } : null); const [v, setV] = useState<New>(NEW); const [beside, setBeside] = useState<Aside | null>(null);
  const [kind, setKind] = useState<'emergency' | 'direct'>('emergency'); const [what, setWhat] = useState(told?.what ?? ''); const [by, setBy] = useState(told?.came_by ?? ''); const [theatre, setTheatre] = useState(false); const [q, setQ] = useState(''); const [doctor, setDoctor] = useState(''); const [bed, setBed] = useState<FreeBed | null>(null);
  const [error, setError] = useState<string | null>(null); const [done, setDone] = useState<(Admitted & { name: string; bed: string; doctor: string }) | null>(null); const [busy, save] = useTransition(); const [round, setRound] = useState(0); const top = useRef<HTMLDivElement>(null);

  const guess = useMemo(() => suggest(what, first.words), [what, first.words]); const doctors = useMemo(() => doctorsInOrder(d.doctors, guess?.speciality ?? '', q), [d.doctors, guess, q]); const wards = useMemo(() => byWard(d.beds), [d.beds]); const doc = d.doctors.find((x) => x.id === doctor) ?? null;
  const pid = who?.kind === 'known' ? who.id : null; const row = d.coming.find((x) => x.pid === pid) ?? null;
  useEffect(() => { setBeside(null); if (!pid) return; let on = true; void poll(`/api/board?what=aside&id=${pid}&centre=${first.centre}`).then(async (r) => { const x = await r.json(); if (on && r.ok) setBeside(x as Aside); }).catch(() => undefined); return () => { on = false; }; }, [pid, first.centre]);
  // The bed that was picked may have been given to somebody else in the meantime.
  useEffect(() => { if (bed && !d.beds.some((b) => b.id === bed.id)) { setError(`Bed ${bed.code} was just taken. Pick another one.`); setBed(null); } }, [d.beds, bed]);
  const number = v.mobile.replace(/\D/g, ''); const same = useFind(who?.kind === 'new' && number.length >= 10 ? number.slice(-10) : '').look?.rows ?? [];

  const inBed = beside?.person.here?.place === 'bed'; const dead = Boolean(beside?.person.died_on); const name = who?.kind === 'known' ? who.name : who?.kind === 'unknown' ? v.name.trim() || UNKNOWN[v.sex] || 'Unknown patient' : who ? v.name.trim() : '';
  const pick = (o: FoundPatient) => { setError(null); setWho({ kind: 'known', id: o.person_id, name: o.name }); const c = d.coming.find((x) => x.pid === o.person_id); if (c) { setWhat((w) => w || c.what); setBy((w) => w || (c.came_by ?? '')); } };
  const take = (c: OnTheWay) => { setError(null); setKind('emergency'); setWho({ kind: 'known', id: c.pid, name: c.name }); setWhat(c.what); setBy(c.came_by ?? ''); };
  const clear = useCallback(() => { setWho(null); setTyped(''); setV(NEW); setWhat(''); setBy(''); setTheatre(false); setKind('emergency'); setQ(''); setDoctor(''); setBed(null); setError(null); setRound((n) => n + 1); }, []);
  const go = () => {
    if (!who) { setError('Who is it? Find the patient, add a new one, or say that nobody knows.'); return; } if (!doctor) { setError('Pick the doctor.'); return; } if (!bed) { setError('Pick a free bed.'); return; }
    const i: AdmitInput = { centre: first.centre, doctor, bed: bed.id, kind, what, theatre, by, ...(who.kind === 'known' ? { person: who.id } : { name: v.name, mobile: v.mobile, age: v.age, sex: v.sex, practice: v.practice, unknown: who.kind === 'unknown' }) };
    save(async () => { setError(null); const r = await admitNow(i); if (!r.done) { setError(r.error ?? 'The patient could not be admitted.'); if (r.refused) void load(); return; } setDone({ ...r.done, name, bed: bed.code, doctor: doc?.name ?? '' }); clear(); void load(); window.dispatchEvent(new Event('h1:changed')); top.current?.scrollIntoView({ block: 'start' }); });
  };
  const put = (k: 'name' | 'mobile' | 'age') => (e: React.ChangeEvent<HTMLInputElement>) => { setV({ ...v, [k]: e.target.value }); setError(null); };

  return (
    <div ref={top} className="scroll-mt-20">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">{kind === 'direct' ? 'Direct admission' : 'Emergency admission'}</h1><p className="text-grid text-slate-600">The patient goes to the bed first. The papers follow.{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The beds may be old.</span> : null}</p>
        {first.centres.length > 1 ? <label className="ml-auto flex items-center gap-2 text-grid"><span className="text-slate-600">Hospital</span><select value={first.centre} onChange={(e) => router.replace(`/admissions/direct?${new URLSearchParams({ centre: e.target.value, ...(pid ? { person: pid } : {}) })}`)} className={cx(field, '!w-40')} data-keep-words>{first.centres.map((c) => <option key={c.id} value={c.id}>{place(c.name)}</option>)}</select></label> : null}
        <Link href="/beds" className={cx(btn(), first.centres.length > 1 ? '' : 'ml-auto')}>Beds</Link></div>
      {done ? <div role="status" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
        <p className="min-w-0 flex-1"><b className="font-semibold">Admitted</b>: <span data-keep-words>{done.name}, {done.bed}, {plain(done.doctor)}</span></p><Link href={`/inpatients/${done.stay}`} className={btn()}>Open the stay</Link><Link href={`/cases/${done.kase}/checklist`} className={btn('main')}>Papers now</Link></div> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_19rem_21rem]">
        <div className="min-w-0 space-y-3 lg:col-span-2 xl:col-span-1">
          <ComingList rows={d.coming} at={d.at} picked={d.coming.find((x) => x.pid === pid)?.id ?? null} onPick={take} onDone={() => { clear(); void load(); window.dispatchEvent(new Event('h1:changed')); }} />
          <Panel>
            {who === null ? <><PanelHead title="Who is it?" /><FinderBox key={round} typed={typed} onType={(x) => { setTyped(x); setError(null); }} onPick={pick} onNew={() => { setV({ ...NEW, ...fromTyped(typed) }); setWho({ kind: 'new' }); setError(null); }} autoFocus
              more={<button type="button" onClick={() => { setV(NEW); setWho({ kind: 'unknown' }); setError(null); }} className={cx(btn('plain', 'md'), 'max-xl:h-12 xl:h-[42px]')}><CircleHelp className="h-4 w-4" aria-hidden /><span>Nobody knows</span></button>} /></>
              : who.kind === 'known' ? (
                <><div className="flex items-start gap-3 p-3"><Face name={who.name} size="lg" /><div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words>{who.name}</h2><p className="text-xs text-slate-600" data-keep-words>{beside ? [sexAge(beside.person.age, beside.person.sex), beside.person.h1, beside.person.phones.map(phoneText).join(', '), beside.person.city].filter(Boolean).join(', ') : row ? [sexAge(row.age, row.sex), row.h1].filter(Boolean).join(', ') : ' '}</p>{dead ? <p className="mt-1"><Chip tone="bad">The patient has died</Chip></p> : null}</div>
                  <button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Another patient</span></button></div>
                  {beside?.person.here ? <HereBar h={beside.person.here} talk={false} /> : null}
                  {beside && beside.open.length > 0 ? <div className="border-t border-line px-3 py-2"><p className="text-xs font-semibold text-slate-700">Open for this patient</p><AlsoOpen rows={beside.open} person={who.id} /></div> : null}</>
              ) : (
                <><PanelHead title={who.kind === 'new' ? 'New patient' : 'Nobody knows who it is'}><button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Back to the search</span></button></PanelHead>
                  <div className="grid gap-3 p-3 sm:grid-cols-2">
                    {who.kind === 'new' ? <Field label="Mobile number, of the patient or the family"><input value={v.mobile} onChange={put('mobile')} type="tel" inputMode="numeric" autoComplete="off" autoFocus={!v.mobile} className={field} /></Field> : null}
                    <Field label={who.kind === 'new' ? 'Full name' : 'A name, if somebody said one'}><input value={v.name} onChange={put('name')} maxLength={120} autoComplete="off" autoFocus={who.kind === 'new' && Boolean(v.mobile)} className={field} /></Field>
                    {same.length > 0 ? <div className="rounded-md border border-amber-400 bg-amber-50 p-2.5 sm:col-span-2" role="status"><p className="text-grid font-semibold">On record with this number. Is it one of them?</p><ul className="mt-1 divide-y divide-amber-200">{same.map((o) => <li key={o.person_id} className="flex items-center gap-2 py-1"><span className="min-w-0 flex-1 truncate text-grid" data-keep-words><b className="font-semibold">{o.name}</b>{[sexAge(o.age, o.sex), o.h1].filter(Boolean).map((x) => `, ${x}`).join('')}</span><button type="button" onClick={() => pick(o)} className={btn('main')}>Yes, this one</button></li>)}</ul></div> : null}
                    <div className="flex flex-wrap items-end gap-x-3 gap-y-2 sm:col-span-2"><Field label={who.kind === 'new' ? 'Age' : 'About how old?'}><input value={v.age} onChange={put('age')} type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={cx(field, '!w-24')} /></Field>
                      <div role="group" aria-label="Man or woman"><span className="mb-1 block text-xs font-medium text-slate-600">Man or woman</span><div className="flex gap-1.5">{SEX.map(([k, l]) => <button key={k} type="button" aria-pressed={v.sex === k} onClick={() => { setV({ ...v, sex: v.sex === k ? '' : k }); setError(null); }} className={cx(btn('plain', 'md'), 'max-lg:h-11 lg:h-9', v.sex === k && picked)}>{l}</button>)}</div></div></div>
                    {who.kind === 'unknown' ? <p className="text-grid text-slate-700 sm:col-span-2">Your desk gets 4 hours to find out who it is. When the patient is on record already, both are joined.</p> : null}
                    <label className="flex min-h-9 items-center gap-2 text-grid text-slate-700 sm:col-span-2"><input type="checkbox" checked={v.practice} onChange={(e) => setV({ ...v, practice: e.target.checked })} className="h-4 w-4 accent-teal-700" /><span>Only for practice, stays out of the reports</span></label>
                  </div></>)}
          </Panel>
          <Panel className="space-y-3 p-3">
            <div role="group" aria-label="Is it an emergency?" className="flex flex-wrap gap-1.5">{([['emergency', 'Emergency'], ['direct', 'Sent in by the doctor']] as const).map(([k, l]) => <button key={k} type="button" aria-pressed={kind === k} onClick={() => setKind(k)} className={cx(btn('plain', 'md'), 'max-lg:h-11 lg:h-9', kind === k && picked)}>{l}</button>)}</div>
            <div><label htmlFor="what" className="mb-1 block text-head font-semibold">{kind === 'direct' ? 'What for?' : 'What happened?'}</label><input id="what" value={what} onChange={(e) => setWhat(e.target.value)} maxLength={200} autoComplete="off" placeholder="Chest pain for one hour, sweating" className={field} />
              {guess ? <p className="mt-1.5 flex items-center gap-1.5 text-grid text-ai-800" role="status"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><span className="text-slate-700"><b className="font-semibold text-ai-800">{first.doctors.find((x) => x.speciality_id === guess.speciality)?.speciality}</b> <span>doctors stand first, because of</span> <span data-keep-words>“{guess.word}”</span></span></p> : null}</div>
            <CameBy label="How did the patient come?" value={by} onPick={setBy} />
            <label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" checked={theatre} onChange={(e) => setTheatre(e.target.checked)} className="h-4 w-4 accent-teal-700" /><span>An operation or a procedure is needed. The theatre desk is told at once.</span></label>
          </Panel>
        </div>
        <Panel className="min-w-0"><PanelHead title="Doctor" note={<span data-keep-words>{doctors.length}</span>} />
          <div className="border-b border-line p-2"><label className="flex h-11 items-center gap-1.5 rounded-md border border-slate-300 bg-white px-2.5 focus-within:border-brand xl:h-9"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or speciality" aria-label="Name or speciality" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none xl:text-grid" /></label></div>
          {doctors.length === 0 ? <p className="px-3 py-6 text-grid text-slate-600">{d.doctors.length === 0 ? 'No doctor is set up for this hospital yet. An admin adds them in Settings, under Consultants.' : 'No doctor fits.'}</p> : (
            <ul className="max-h-[24rem] divide-y divide-line overflow-y-auto xl:max-h-[calc(100dvh-19rem)]">{doctors.map((x) => { const on = doctor === x.id; return (
              <li key={x.id}><button type="button" aria-pressed={on} onClick={() => { setDoctor(x.id); setError(null); }} className={cx('flex min-h-12 w-full items-center gap-2 px-3 py-1.5 text-left xl:min-h-0', on ? 'bg-brand text-white' : 'hover:bg-teal-50')}><span className="min-w-0 flex-1"><span className="block truncate text-grid font-medium" data-keep-words>{plain(x.name)}</span><span className={cx('block truncate text-xs', on ? 'text-white' : 'text-slate-600')}><span>{x.speciality}</span>, <span data-keep-words>{x.beds}</span> <span>in bed</span></span></span>
                {x.now ? <span className={cx('shrink-0 rounded px-1.5 text-xs font-medium leading-5', on ? 'bg-white/20 text-white' : x.now === 'theatre' ? 'bg-amber-100 text-amber-900' : 'bg-emerald-100 text-emerald-900')}>{x.now === 'theatre' ? 'In theatre' : 'OPD now'}</span> : null}</button></li>); })}</ul>)}
        </Panel>
        <Panel className="min-w-0"><PanelHead title="Free bed" note={<span data-keep-words>{d.beds.length}</span>} />
          <div className="max-h-[28rem] overflow-y-auto xl:max-h-[calc(100dvh-16rem)]">
            {wards.length === 0 ? <p className="px-3 py-6 text-grid"><b className="font-semibold">No bed is free.</b> <span className="text-slate-600">See below what is free soon, or ask the room coordinator.</span></p> : wards.map((w) => (
              <section key={w.ward} className="border-b border-line p-2.5 last:border-0"><h3 className="mb-1.5 flex items-baseline gap-2 text-grid"><b className="font-semibold" data-keep-words>{w.ward}</b><span className="text-xs text-slate-600"><span data-keep-words>{w.beds.length}</span> <span>of</span> <span data-keep-words>{d.full[w.ward]?.[1] ?? w.beds.length}</span> <span>free</span></span></h3>
                <div className="flex flex-wrap gap-1">{w.beds.map((b) => <button key={b.id} type="button" aria-pressed={bed?.id === b.id} title={b.room ?? undefined} onClick={() => { setBed(b); setError(null); }} className={cx('h-11 min-w-[4.25rem] rounded-md border px-1.5 text-grid font-medium tabular-nums xl:h-8', bed?.id === b.id ? picked : 'border-slate-300 bg-white hover:border-brand hover:bg-teal-50')}><span data-keep-words>{b.code}</span></button>)}</div></section>))}
            {d.soon.length > 0 ? <section className="border-t border-line bg-slate-50 p-2.5"><h3 className="text-xs font-semibold text-slate-700">Free soon, being cleaned since</h3><p className="mt-0.5 text-xs text-slate-600" data-keep-words>{d.soon.slice(0, 12).map((s) => `${s.code}, ${clock(s.since)}`).join('; ')}</p></section> : null}</div>
        </Panel>
      </div>
      <div className="sticky bottom-0 z-20 mt-3 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] max-lg:bottom-[calc(56px+env(safe-area-inset-bottom))]">
        {error ? <p role="alert" className="w-full rounded-md bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{error}</p> : inBed ? <p role="alert" className="w-full rounded-md bg-amber-50 px-2.5 py-2 text-grid font-medium text-amber-900">This patient is in a bed already.</p> : null}
        <p className="min-w-0 flex-1 text-grid" aria-live="polite"><b className="block truncate font-semibold">{who ? <span data-keep-words>{name || '…'}</span> : <span className="text-amber-800">Who is it?</span>}</b><span className="block truncate text-slate-700">{doc ? <span data-keep-words>{plain(doc.name)}</span> : <span className="text-amber-800">No doctor yet</span>}{', '}{bed ? <><span>bed</span> <b className="font-semibold" data-keep-words>{bed.code}</b></> : <span className="text-amber-800">no bed yet</span>}</span></p>
        <button type="button" onClick={go} disabled={busy || dead || inBed} className={cx(btn('main', 'md'), 'px-6 max-lg:h-11')}>{busy ? 'Saving' : 'Admit now'}</button></div>
    </div>
  );
}
