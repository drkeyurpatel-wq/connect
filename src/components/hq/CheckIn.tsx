'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { Columns3, Printer, RotateCcw, Search, UserRoundPlus, X } from 'lucide-react';
import { checkInHere, takeBackCheckIn, type CheckInInput } from '@/app/(staff)/opd/actions';
import Link from '@/components/shared/Link';
import { bookedLike, bookingAt, inOrder, meantDoctor, presence, waitFor, type AtDesk, type Booked, type DeskData, type DeskDoctor, type Found, type TokenCard } from '@/lib/check-in';
import { clock, dayWord } from '@/lib/due';
import { plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { Story } from './Consult';
import { Wanted } from './Here';
import { useLive, useNow } from './live';
import { Basics } from './StepBox';
import { Field, field } from './step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';

type Who = { kind: 'known'; id: string; name: string; booking?: string } | { kind: 'new' } | null;
type New = { name: string; mobile: string; age: string; gender: string; city: string; language: string; why: string; practice: boolean };
const NOBODY: New = { name: '', mobile: '', age: '', gender: '', city: '', language: 'gu', why: '', practice: false };
const LANG: [string, string][] = [['gu', 'Gujarati'], ['hi', 'Hindi'], ['en', 'English']]; const SEX: [string, string][] = [['male', 'Man'], ['female', 'Woman'], ['other', 'Other']];
const hhmm = (t: string) => clock(`2026-01-01T${t}:00+05:30`);

/** The day in words, so that "today" and "tomorrow" can be translated. */
const Day = ({ at }: { at: string }) => { const w = dayWord(at); return /\d/.test(w) ? <span data-keep-words>{w}</span> : <span>{w}</span>; };

/** Buttons of which one is picked. */
function Pick({ label, options, value, onPick }: { label: string; options: [string, string][]; value: string; onPick: (v: string) => void }) {
  return <div role="group" aria-label={label}><span className="mb-1 block text-xs font-medium text-slate-600">{label}</span><div className="flex flex-wrap gap-1.5">{options.map(([k, l]) => <button key={k} type="button" aria-pressed={value === k} onClick={() => onPick(value === k ? '' : k)} className={cx(btn('plain'), 'max-xl:h-11 xl:!h-9', value === k && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></div>;
}

/** The front desk's machine: find the patient while typing, or add one; pick the doctor by the queue; give the token. Then the next patient. */
export function CheckIn({ first, centre, start, known }: { first: DeskData; centre: string; /** Typed on another screen, or a patient who was picked there. */ start: string; known: { id: string; name: string } | null }) {
  const { data: d, load, stale } = useLive<DeskData>(`/api/board?what=desk&centre=${centre}`, first, 20); const now = useNow(d.at); const words = first.words ?? {}; const why = first.why ?? [];
  const [typed, setTyped] = useState(start); const [found, setFound] = useState<Found[] | null>(null); const [looking, setLooking] = useState(false); const [who, setWho] = useState<Who>(known ? { kind: 'known', ...known } : null); const [at, setAt] = useState<AtDesk | null>(null);
  const [fresh, setFresh] = useState<New>(NOBODY); const [doctor, setDoctor] = useState<string | null>(null); const [problem, setProblem] = useState(''); /** Is the open booking this visit? Null until the desk says so. */ const [same, setSame] = useState<boolean | null>(null); const [basics, setBasics] = useState({ age: '', gender: '' });
  const [card, setCard] = useState<TokenCard | null>(null); const [error, setError] = useState<string | null>(null); const [busy, save] = useTransition(); const box = useRef<HTMLInputElement>(null); const [mark, setMark] = useState(0);

  const booked = useMemo(() => bookedLike(d.booked, typed), [d.booked, typed]); const others = useMemo(() => (found ?? []).filter((f) => !booked.some((b) => b.pid === f.person_id)), [found, booked]);
  const digits = typed.replace(/\D/g, ''); const isNumber = digits.length > 0 && !/[a-z]/i.test(typed);

  // Known patients, while the desk is typing. A whole mobile number, a Health1 ID, the last four digits or a piece of the name.
  const lookFor = who?.kind === 'new' ? (fresh.mobile.replace(/\D/g, '').length >= 10 ? fresh.mobile.replace(/\D/g, '').slice(-10) : '') : who ? '' : typed.trim();
  useEffect(() => {
    setFound(null); if (lookFor.length < 3 || (isNumber && who === null && digits.length > 4 && digits.length < 10 && !/^h1/i.test(lookFor))) { setLooking(false); return; }
    const stop = new AbortController(); setLooking(true);
    const t = setTimeout(() => { fetch(`/api/patients?${new URLSearchParams({ q: lookFor })}`, { signal: stop.signal }).then((r) => (r.ok ? r.json() : { rows: [] })).then((x: { rows: Found[] }) => { setFound(x.rows); setLooking(false); setMark(0); }).catch(() => undefined); }, 200);
    return () => { clearTimeout(t); stop.abort(); };
  }, [lookFor, isNumber, digits.length, who]);

  // A patient was picked: what is booked today, who saw the patient last, and what is still open.
  const pid = who?.kind === 'known' ? who.id : null; const booking = who?.kind === 'known' ? who.booking : undefined;
  useEffect(() => {
    setAt(null); if (!pid) return; let on = true;
    void poll(`/api/board?what=at-desk&id=${pid}&centre=${centre}`).then(async (r) => { const x = await r.json(); if (!on) return; if (!r.ok) { setError(x.error); return; } const a = x as AtDesk; setAt(a);
      setDoctor((v) => v ?? a.booked.find((b) => b.id === booking)?.doctor_id ?? meantDoctor(a.booked)); }).catch(() => setError('No connection. Try again.'));
    return () => { on = false; };
  }, [pid, booking, centre]);

  const clear = useCallback(() => { setSame(null); setWho(null); setTyped(''); setFound(null); setDoctor(null); setProblem(''); setFresh(NOBODY); setBasics({ age: '', gender: '' }); setError(null); setCard(null); setTimeout(() => box.current?.focus(), 0); }, []);
  const pick = (id: string, name: string, b?: Booked) => { setSame(null); setError(null); setCard(null); setDoctor(b?.doctor_id ?? null); setWho({ kind: 'known', id, name, booking: b?.id }); };
  const addNew = () => { setError(null); setCard(null); setDoctor(null); setFresh({ ...NOBODY, name: isNumber ? '' : typed.trim(), mobile: isNumber ? digits : '' }); setWho({ kind: 'new' }); };
  const send = (i: CheckInInput) => save(async () => { setError(null); const r = await checkInHere(i); if (r.card) { clear(); setCard(r.card); window.dispatchEvent(new Event('h1:changed')); void load(); } else setError(r.error ?? 'The patient could not be checked in.'); });
  const undo = (visit: string) => save(async () => { setError(null); const r = await takeBackCheckIn(visit); if (r.error) setError(r.error); else { window.dispatchEvent(new Event('h1:changed')); void load(); if (card?.visit === visit) clear(); } });
  const today = at?.booked.find((b) => b.id === booking || dayWord(b.at) === 'today'); const { used, open, likely } = bookingAt(at?.booked ?? [], doctor); const instead = open !== null && (same ?? likely); const already = at?.here.find((h) => h.doctor_id === doctor);
  const go = () => {
    if (!doctor) { setError('Pick the doctor.'); return; }
    const base = { centre, doctor, reason: problem }; if (who?.kind === 'new') send({ ...base, ...fresh });
    else if (who) send(used ? { ...base, appointment: used.id, age: basics.age, gender: basics.gender } : { ...base, person: who.id, insteadOf: instead ? open.id : undefined, age: basics.age, gender: basics.gender });
  };
  const list: { key: string; run: () => void }[] = [...booked.map((b) => ({ key: b.id, run: () => pick(b.pid, b.name, b) })), ...others.map((o) => ({ key: o.person_id, run: () => pick(o.person_id, o.name) }))];
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); setMark((m) => Math.min(m + 1, list.length - 1)); } else if (e.key === 'ArrowUp') { e.preventDefault(); setMark((m) => Math.max(m - 1, 0)); }
    else if (e.key === 'Enter' && typed.trim()) { e.preventDefault(); if (list.length > 0) list[Math.min(mark, list.length - 1)].run(); else if (!looking) addNew(); } else if (e.key === 'Escape') { setTyped(''); }
  };
  const picked = d.doctors.find((x) => x.id === doctor) ?? null; const waiting = d.doctors.reduce((a, x) => a + x.waiting, 0); const come = d.booked.filter((b) => !b.video);

  return (
    <div className="print:hidden">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Check in</h1><p className="text-grid text-slate-600"><span data-keep-words>{come.length}</span> <span>booked and not here yet</span>, <span data-keep-words>{waiting}</span> <span>waiting for a doctor</span>{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        <Link href="/opd" className={cx(btn(), 'ml-auto')}><Columns3 className="h-4 w-4" aria-hidden /><span>OPD now</span></Link></div>
      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[minmax(0,1fr)_400px]">
        {who === null ? (
          <div className="space-y-3">
          {card ? <Ticket c={card} busy={busy} onBack={() => undo(card.visit)} onBasics={() => setCard({ ...card, age: card.age ?? 0, sex: card.sex ?? 'other' })} /> : null}
          <Panel>
            <div className="border-b border-line p-3"><label className="flex h-12 items-center gap-2 rounded-lg border-2 border-slate-300 px-3 focus-within:border-brand"><Search className="h-5 w-5 shrink-0 text-slate-500" aria-hidden />
              <input ref={box} autoFocus value={typed} onChange={(e) => { setTyped(e.target.value); setMark(0); }} onKeyDown={onKey} placeholder="Mobile number, name or Health1 ID" aria-label="Mobile number, name or Health1 ID" autoComplete="off" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-name shadow-none outline-none focus:!shadow-none" />
              {typed ? <button type="button" onClick={() => { setTyped(''); box.current?.focus(); }} aria-label="Clear the search" className="grid h-8 w-8 place-items-center rounded hover:bg-slate-100"><X className="h-4 w-4 text-slate-500" aria-hidden /></button> : null}</label>
              <div className="mt-2 flex flex-wrap items-center gap-2"><button type="button" onClick={addNew} className={btn(typed.trim() && list.length === 0 && !looking && found !== null ? 'main' : 'plain')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>New patient</span></button>
                <span className="text-xs text-slate-600" role="status">{looking ? <span>Looking</span> : typed.trim() && list.length === 0 && found !== null ? <span>Nobody on record fits. Add a new patient.</span> : isNumber && digits.length > 4 && digits.length < 10 ? <span>Type all 10 digits, or only the last 4.</span> : <span className="max-md:hidden">Start typing. Enter opens the first one.</span>}</span></div>
              {error ? <p role="alert" className="mt-2 rounded bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{error}</p> : null}
            </div>
            {others.length > 0 ? <section><h2 className="border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700">On record</h2><ul className="divide-y divide-line">{others.map((o, i) => <li key={o.person_id}><button type="button" onClick={() => pick(o.person_id, o.name)} className={cx('flex min-h-12 w-full items-center gap-3 px-3 py-1.5 text-left hover:bg-teal-50', mark === booked.length + i && typed && 'bg-teal-50')}>
              <Face name={o.name} /><span className="min-w-0 flex-1"><span className="block truncate text-head"><b className="font-semibold" data-keep-words>{o.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(o.age, o.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[o.h1, o.mobile_masked, o.city].filter(Boolean).join(', ')}</span></span>{o.died_on ? <Chip><span>Has died</span></Chip> : o.ticket ? <Chip tone="good"><span data-keep-words>{o.ticket}</span></Chip> : null}</button></li>)}</ul></section> : null}
            <section><h2 className="border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700"><span>Booked for today</span> <span className="font-normal text-slate-600" data-keep-words>{booked.length}</span></h2>
              {booked.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">{typed.trim() ? 'Nobody booked for today fits.' : 'Nobody else is booked for today.'}</p> : <ul className="divide-y divide-line xl:max-h-[calc(100dvh-16.5rem)] xl:overflow-y-auto">{booked.map((b, i) => { const late = !b.video && Date.parse(b.at) < now - 15 * 60_000; return (
                <li key={b.id} className={cx('flex items-center gap-3 pr-3', mark === i && typed && 'bg-teal-50')}><button type="button" onClick={() => pick(b.pid, b.name, b)} className="flex min-h-12 min-w-0 flex-1 items-center gap-3 py-1.5 pl-3 text-left hover:bg-teal-50 xl:min-h-0 xl:py-1">
                  <span className={cx('w-16 shrink-0 text-grid font-semibold tabular-nums', late && 'text-amber-800')} data-keep-words>{clock(b.at)}</span><span className="min-w-0 flex-1"><span className="block truncate text-head"><b className="font-semibold" data-keep-words>{b.name}</b> <span className="text-xs text-slate-600" data-keep-words>{sexAge(b.age, b.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[b.h1, b.area].filter(Boolean).join(', ')}</span></span>
                  <span className="hidden w-44 shrink-0 truncate text-grid sm:block" data-keep-words>{plain(b.doctor)}</span></button>
                  {b.video ? <Chip tone="none"><span>On video</span></Chip> : <button type="button" disabled={busy} onClick={() => send({ centre, appointment: b.id })} className={cx(btn('plain'), 'shrink-0 max-md:h-11')}>Check in</button>}</li>); })}</ul>}</section>
          </Panel></div>
        ) : (
          <Panel>
            {who.kind === 'known' ? (
              <div className="flex items-start gap-3 border-b border-line p-3"><Face name={who.name} size="lg" /><div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words>{who.name}</h2><p className="text-xs text-slate-600" data-keep-words>{at ? [sexAge(at.person.age, at.person.sex), at.person.h1, at.person.mobile, at.person.city].filter(Boolean).join(', ') : '\u00a0'}</p>
                <p className="mt-1 flex flex-wrap gap-1.5">{today ? <Chip tone="good"><span>Booked for</span> <span data-keep-words>{clock(today.at)}, {plain(today.doctor)}</span></Chip> : null}{today?.video ? <Chip tone="info"><span>Was booked as a video visit</span></Chip> : null}{at?.here.map((h) => <Chip key={h.visit} tone="warn"><span>Already here</span>: <span data-keep-words>{h.token}, {plain(h.doctor)}</span></Chip>)}{at?.booked.filter((b) => b !== today && b !== open).slice(0, 1).map((b) => <Chip key={b.id}><span>Next visit</span> <span data-keep-words>{dayWord(b.at)}, {plain(b.doctor)}</span></Chip>)}</p></div>
                <button type="button" onClick={clear} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Another patient</span></button></div>
            ) : (
              <div className="flex items-center gap-2 border-b border-line p-3"><h2 className="text-name font-semibold">New patient</h2><button type="button" onClick={clear} className={cx(btn('quiet'), 'ml-auto')}><X className="h-4 w-4" aria-hidden /><span>Back to the list</span></button></div>
            )}
            {at && at.calls.length > 0 ? <Wanted calls={at.calls} className="border-b border-teal-200" /> : null}
            <form onSubmit={(e) => { e.preventDefault(); go(); }} className="space-y-3 p-3">
              {who.kind === 'new' ? <NewFields v={fresh} set={(v) => { setFresh(v); setError(null); }} known={others} onKnown={(o) => pick(o.person_id, o.name)} /> : null}
              {at && (at.person.age === null || at.person.sex === null) ? <div className="flex flex-wrap items-end gap-x-4 gap-y-2 rounded-md border border-amber-300 bg-amber-50 p-2.5">{at.person.age === null ? <Field label="Age"><input value={basics.age} onChange={(e) => setBasics({ ...basics, age: e.target.value })} type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={cx(field, '!w-20')} /></Field> : null}{at.person.sex === null ? <Pick label="Man or woman" options={SEX} value={basics.gender} onPick={(v) => setBasics({ ...basics, gender: v })} /> : null}<span className="pb-2 text-xs text-amber-900">Missing on the record: ask and fill in</span></div> : null}
              {open ? <div role="group" aria-labelledby="open-booking" className="rounded-md border border-teal-300 bg-teal-50 p-2.5">
                <p id="open-booking" className="text-grid text-slate-900"><span>Booked for</span> <b className="font-semibold"><Day at={open.at} /><span data-keep-words>, {clock(open.at)}, {plain(open.doctor)}</span></b></p>
                <div className="mt-2 flex flex-wrap gap-1.5">{([[true, dayWord(open.at) === 'today' ? 'Sees this doctor instead' : 'Comes today instead'], [false, 'That visit stays as well']] as const).map(([v, l]) => <button key={l} type="button" aria-pressed={instead === v} onClick={() => setSame(v)} className={cx(btn('plain'), 'max-xl:h-11 xl:!h-9', instead === v && '!border-brand !bg-brand !text-white')}>{l}</button>)}</div></div> : null}
              <div><Field label="What is the problem? The doctor reads it before the patient comes in"><input value={problem} onChange={(e) => setProblem(e.target.value)} maxLength={200} autoComplete="off" className={field} /></Field>
                {picked?.sid && words[picked.sid]?.length ? <div className="mt-1.5 flex flex-wrap gap-1.5">{words[picked.sid].map((w) => <button key={w} type="button" onClick={() => setProblem(w)} className={cx('h-9 rounded-full border px-3 text-xs xl:h-7 xl:px-2.5', problem === w ? 'border-brand bg-teal-50 font-medium text-teal-900' : 'border-slate-300 bg-white text-slate-700 hover:border-brand')} data-keep-words>{w}</button>)}</div> : null}</div>
              {who.kind === 'new' ? <Pick label="Ask: why did you choose Health1?" options={why.map((w) => [w.code, w.name])} value={fresh.why} onPick={(v) => { setFresh({ ...fresh, why: v }); setError(null); }} /> : null}
              {already ? <p className="text-grid font-medium text-amber-800"><span>This patient already has a token for this doctor</span>: <span data-keep-words>{already.token}</span></p> : null}
              {error ? <p role="alert" className="rounded bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{error}</p> : null}
              <div className="save-bar sticky bottom-0 -mx-3 -mb-3 flex flex-wrap items-center gap-3 border-t border-line bg-white p-3 max-lg:bottom-[calc(56px+env(safe-area-inset-bottom))]">
                <div className="min-w-0 flex-1 text-grid">{picked ? <><span className="block truncate font-semibold" data-keep-words>{plain(picked.name)}</span><Queue d={picked} /></> : <button type="button" onClick={() => document.getElementById('doctors')?.scrollIntoView({ block: 'start' })} className="min-h-11 text-left font-medium text-amber-800 underline-offset-2 hover:underline xl:min-h-0 xl:cursor-default xl:no-underline">Pick the doctor</button>}</div>
                <button type="submit" disabled={busy || Boolean(already) || (who.kind === 'known' && !at)} className={cx(btn('main', 'md'), 'px-5')}>{busy ? 'Saving' : 'Check in, give token'}</button></div>
            </form>
            {who.kind === 'known' ? at ? <div className="border-t border-line"><Story b={at.brief} person={who.id} desk /></div> : <p className="border-t border-line px-3 py-4 text-grid text-slate-600">Loading</p> : null}
          </Panel>
        )}
        <div className="space-y-3">
          <Doctors rows={d.doctors} now={now} picked={doctor} short={d.done.length > 0} onPick={who ? (id) => { setDoctor(id); setError(null); } : undefined} meant={[today?.doctor_id ?? null, at?.last_doctor ?? null]} />
          {d.done.length > 0 && !who ? <Panel><PanelHead title="Checked in by you" /><ul className="divide-y divide-line">{d.done.map((x) => <li key={x.id} className="flex items-center gap-2.5 px-3 py-1.5"><span className="grid h-7 min-w-[28px] place-items-center rounded bg-slate-100 px-1 text-grid font-bold tabular-nums" data-keep-words>{x.token}</span><Link href={`/opd?open=opd:${x.id}`} className="min-w-0 flex-1"><span className="block truncate text-grid font-medium" data-keep-words>{x.name}</span><span className="block truncate text-xs text-slate-600" data-keep-words>{clock(x.at)}, {plain(x.doctor)}</span></Link>{x.undo ? <button type="button" disabled={busy} onClick={() => undo(x.id)} className={cx(btn('quiet'), 'shrink-0')}><RotateCcw className="h-3.5 w-3.5" aria-hidden /><span>Take back</span></button> : null}</li>)}</ul></Panel> : null}
        </div>
      </div>
    </div>
  );
}

/** How long the queue of a doctor is, in words. */
function Queue({ d }: { d: DeskDoctor }) {
  const m = waitFor(d.waiting, d.inside > 0, d.each);
  return <span className="block truncate text-xs text-slate-600">{d.waiting === 0 && d.inside === 0 ? <span>Nobody before</span> : <><span data-keep-words>{d.waiting + d.inside}</span> <span>before</span></>}{m ? <>, <span>about</span> <span data-keep-words>{m} min</span></> : null}</span>;
}

function NewFields({ v, set, known, onKnown }: { v: New; set: (v: New) => void; known: Found[]; onKnown: (f: Found) => void }) {
  const put = (k: keyof New) => (e: React.ChangeEvent<HTMLInputElement>) => set({ ...v, [k]: e.target.value }); const nameFirst = v.mobile.length >= 10;
  return (
    <div className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
      <Field label="Mobile number"><input value={v.mobile} onChange={put('mobile')} type="tel" inputMode="numeric" autoComplete="off" autoFocus={!nameFirst} className={field} /></Field>
      <Field label="Full name"><input value={v.name} onChange={put('name')} maxLength={120} autoComplete="off" autoFocus={nameFirst} className={field} /></Field>
      {known.length > 0 && v.mobile.replace(/\D/g, '').length >= 10 ? <div className="rounded-md border border-amber-400 bg-amber-50 p-2.5 sm:col-span-2" role="status"><p className="text-grid font-semibold">On record with this number. Is it one of them?</p><ul className="mt-1 divide-y divide-amber-200">{known.map((o) => <li key={o.person_id} className="flex items-center gap-2 py-1"><span className="min-w-0 flex-1 truncate text-grid" data-keep-words><b className="font-semibold">{o.name}</b> {sexAge(o.age, o.sex)}, {o.h1}</span><button type="button" onClick={() => onKnown(o)} className={btn('main')}>Yes, this one</button></li>)}</ul><p className="mt-1 text-xs text-slate-700">If it is someone else in the family, carry on below.</p></div> : null}
      <div className="flex flex-wrap items-end gap-x-4 gap-y-3"><Field label="Age"><input value={v.age} onChange={put('age')} type="number" inputMode="numeric" min={0} max={120} autoComplete="off" className={cx(field, '!w-20')} /></Field><Pick label="Man or woman" options={SEX} value={v.gender} onPick={(x) => set({ ...v, gender: x })} /></div>
      <Pick label="Speaks" options={LANG} value={v.language} onPick={(x) => set({ ...v, language: x || 'gu' })} />
      <Field label="City or area"><input value={v.city} onChange={put('city')} maxLength={80} autoComplete="off" className={field} /></Field>
      <label className="flex min-h-9 items-center gap-2 self-end text-grid text-slate-700"><input type="checkbox" checked={v.practice} onChange={(e) => set({ ...v, practice: e.target.checked })} className="h-4 w-4 accent-teal-700" /><span>Only for practice, stays out of the reports</span></label>
    </div>
  );
}

/** Every doctor of the hospital with the queue of this minute. */
function Doctors({ rows, now, picked, onPick, meant, short }: { rows: DeskDoctor[]; now: number; picked: string | null; onPick?: (id: string) => void; meant: (string | null)[]; /** Something else stands below it. */ short: boolean }) {
  const [q, setQ] = useState(''); const low = q.trim().toLowerCase(); const list = useMemo(() => inOrder(rows, now, meant.filter((m): m is string => Boolean(m))).filter((d) => !low || `${d.name} ${d.area ?? ''}`.toLowerCase().includes(low)), [rows, now, meant, low]);
  return (
    <Panel id="doctors" className={cx('scroll-mt-16', onPick && 'ring-2 ring-brand/30')}>
      <PanelHead title={onPick ? 'Which doctor?' : 'Doctors and their queue'}><label className="flex h-9 w-40 items-center gap-1.5 rounded-md border border-slate-300 px-2 focus-within:border-brand xl:h-7"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name or speciality" aria-label="Name or speciality" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-grid shadow-none outline-none focus:!shadow-none" /></label></PanelHead>
      {list.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">{rows.length === 0 ? 'No doctor has OPD times here yet. An admin adds them in Settings, under OPD timings.' : 'Nobody fits.'}</p> : <ul tabIndex={onPick ? undefined : 0} aria-label={onPick ? undefined : 'Doctors and their queue'} className={cx('divide-y divide-line xl:overflow-y-auto', onPick ? 'xl:max-h-[calc(100dvh-11rem)]' : short ? 'xl:max-h-[calc(100dvh-29rem)]' : 'xl:max-h-[calc(100dvh-11rem)]')}>{list.map((d) => {
        const p = presence(d, now); const on = picked === d.id; const flag = meant[0] === d.id ? 'Booked' : meant[1] === d.id ? 'Seen last' : null;
        const body = <><span className={cx('mt-1 h-3.5 w-3.5 shrink-0 rounded-full border-2', on ? 'border-brand bg-brand shadow-[inset_0_0_0_2px_#fff]' : p.state === 'now' ? 'border-emerald-600' : 'border-slate-300', !onPick && 'hidden')} aria-hidden /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{plain(d.name)}</span>{flag ? <Chip tone="good"><span>{flag}</span></Chip> : null}</span><span className="block truncate text-xs text-slate-600"><span>{d.area}</span>{d.room ? <>, <span>room</span> <span data-keep-words>{d.room}</span></> : null}</span></span>
          <span className="shrink-0 text-right">{p.state === 'now' ? d.waiting === 0 && d.inside === 0 ? <Chip tone="good"><span>Free now</span></Chip> : <><span className={cx('block text-grid font-semibold tabular-nums', d.waiting >= 5 && 'text-amber-800')}><span data-keep-words>{d.waiting}</span> <span className="font-normal">waiting</span></span>{waitFor(d.waiting, d.inside > 0, d.each) ? <span className="block text-xs text-slate-600"><span>about</span> <span data-keep-words>{waitFor(d.waiting, d.inside > 0, d.each)} min</span></span> : null}</> : p.state === 'later' ? <span className="text-xs text-slate-600"><span>From</span> <span data-keep-words>{hhmm(p.at!)}</span></span> : <span className="text-xs text-slate-500">{p.state === 'over' ? 'Done for today' : 'Not today'}</span>}</span></>;
        return <li key={d.id}>{onPick ? <button type="button" aria-pressed={on} onClick={() => onPick(d.id)} className={cx('flex min-h-12 w-full items-start gap-2.5 px-3 py-1.5 text-left xl:min-h-0', on ? 'bg-teal-50' : 'hover:bg-slate-50')}>{body}</button> : <div className="flex items-start gap-2.5 px-3 py-1.5">{body}</div>}</li>;
      })}</ul>}
    </Panel>
  );
}

/** The token, large enough to read out. The search stands right below it for the next patient. */
function Ticket({ c, busy, onBack, onBasics }: { c: TokenCard; busy: boolean; onBack: () => void; onBasics: () => void }) {
  const m = waitFor(c.before, c.inside, c.each); const blank = c.age === null || c.sex === null;
  return (
    <Panel className="overflow-hidden border-teal-300">
      <div role="status" className="flex flex-wrap items-center gap-x-5 gap-y-2 bg-teal-50 px-4 py-3"><div className="text-center"><p className="text-xs font-medium text-teal-900">Token</p><p className="text-[3.25rem] font-bold leading-none tabular-nums text-teal-900" data-keep-words>{c.token}</p></div>
        <div className="min-w-0 flex-1"><p className="text-name font-semibold leading-tight" data-keep-words>{c.name}</p><p className="text-grid" data-keep-words>{plain(c.doctor)}{c.area ? <span className="text-slate-600">, {c.area}</span> : null}</p>{c.room ? <p className="text-grid font-semibold"><span>Room</span> <span data-keep-words>{c.room}</span></p> : null}
          <p className="text-grid text-slate-700">{c.before === 0 && !c.inside ? <span>Can go in now</span> : <><span data-keep-words>{c.before + (c.inside ? 1 : 0)}</span> <span>before</span>{m ? <>, <span>about</span> <span data-keep-words>{m} min</span></> : null}</>}</p></div>
        <div className="flex flex-wrap gap-2"><button type="button" onClick={() => window.open(`/opd/${c.visit}/token`, 'token', 'width=420,height=560')} className={cx(btn('plain'), 'max-md:h-11')}><Printer className="h-4 w-4" aria-hidden /><span>Print the token</span></button><Link href={`/opd?open=opd:${c.visit}`} className={cx(btn('plain'), 'max-md:h-11')}>Open the visit</Link><button type="button" disabled={busy} onClick={onBack} className={cx(btn('plain'), 'max-md:h-11')}><RotateCcw className="h-4 w-4" aria-hidden /><span>Take back</span></button></div></div>
      {c.calls.length > 0 ? <Wanted calls={c.calls} className="border-t border-teal-200" /> : null}
      {blank ? <Basics person={{ id: c.pid, age: c.age, sex: c.sex }} onDone={onBasics} /> : null}
    </Panel>
  );
}
