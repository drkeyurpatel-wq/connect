'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { BrainCircuit, CalendarPlus, Check, CircleHelp, Clock3, ListPlus, Siren, ThumbsDown, X } from 'lucide-react';
import { AskDesk } from '@/app/(staff)/people/[id]/AskDesk';
import { takeCall, type CallInput, type CallTaken } from '@/app/(staff)/leads/actions';
import { DayPick, WhenPick } from '@/components/line/pick';
import Link from '@/components/shared/Link';
import { KbBody } from '@/components/staff/KbBody';
import { fillScript, onDay } from '@/lib/script';
import { phoneText } from '@/lib/answers';
import type { Aside } from '@/lib/aside';
import type { Week } from '@/lib/booking';
import { suggest, urgentWords, type CallDesk, type FoundPatient } from '@/lib/caller';
import { clock, dayWord } from '@/lib/due';
import { PAYER, place, plain, sexAge } from '@/lib/line';
import { poll } from '@/lib/presence';
import { AlsoOpen } from './AlsoOpen';
import { ComingFields } from './Coming';
import { FinderBox, fromTyped, NewPatientFields, NOBODY, type NewPatient } from './Finder';
import { HereBar } from './Here';
import { StepAside } from './StepAside';
import { Field, field } from './step-parts';
import { btn, Chip, cx, Face, Panel, PanelHead } from './ui';
import { DayName, useWeek, WeekPick } from './WeekPick';

type Who = { kind: 'known'; id: string; name: string } | { kind: 'new' } | null;
type Answer = CallInput['answer'];
type Taken = CallTaken & { name: string; what: Answer; at: string | null; doctor: string | null };
const EMPTY: Week = { from: '', days: [], doctors: [] };
const ANSWERS: { key: Answer; label: string; icon: typeof Check; save: string }[] = [
  { key: 'book', label: 'Book a visit', icon: CalendarPlus, save: 'Book the visit' }, { key: 'again', label: 'Call again later', icon: Clock3, save: 'Save, call again' }, { key: 'question', label: 'Only a question', icon: CircleHelp, save: 'Save and close' },
  { key: 'no', label: 'Does not want to come', icon: ThumbsDown, save: 'Save and close' }, { key: 'list', label: 'Somebody calls back', icon: ListPlus, save: 'Save, to the call list' }, { key: 'emergency', label: 'Comes now, emergency', icon: Siren, save: 'Tell the hospital now' },
];
const SAID: Record<Answer, string> = { book: 'Visit booked', again: 'Will be called again', question: 'Question answered', no: 'Closed', list: 'On the call list', emergency: 'The hospital expects the patient' };

/** A patient is calling: who, what about, and what was agreed, on one screen with every doctor's free times in view. Any part can be filled first. Saved in one step, then the next caller. */
export function CallIn({ first, start, source: from }: { first: CallDesk; start: { q: string; known: { id: string; name: string } | null }; /** How patients usually reach this desk. */ source: string }) {
  const [centre, setCentre] = useState(first.centre); const [typed, setTyped] = useState(start.q); const [who, setWho] = useState<Who>(start.known ? { kind: 'known', ...start.known } : null); const [fresh, setFresh] = useState<NewPatient>(NOBODY);
  const [beside, setBeside] = useState<Aside | null>(null); const [concern, setConcern] = useState(''); const [hand, setHand] = useState<string | null>(null); const [source, setSource] = useState(from); const [payer, setPayer] = useState('');
  const [answer, setAnswer] = useState<Answer>(first.week ? 'book' : 'list'); const [reason, setReason] = useState(''); const [error, setError] = useState<string | null>(null); const [taken, setTaken] = useState<Taken[]>([]); const [busy, save] = useTransition(); const [round, setRound] = useState(0);
  const top = useRef<HTMLDivElement>(null); const whoBox = useRef<HTMLDivElement>(null); const about = useRef<HTMLTextAreaElement>(null); const agreed = useRef<HTMLDivElement>(null);

  const guess = useMemo(() => suggest(concern, first.words), [concern, first.words]); const urgent = useMemo(() => urgentWords(concern, first.words), [concern, first.words]); const speciality = hand ?? guess?.speciality ?? '';
  const b = useWeek({ centre, first: first.week ?? EMPTY, seen: beside?.seen ?? null, speciality: null, wish: null }); const { setSp, clear: clearPick } = b; const specs = b.specs;
  // The table follows what the patient says, as long as the hospital has a doctor for it.
  useEffect(() => { setSp(specs.some((s) => s.id === speciality) ? speciality : ''); }, [speciality, specs, setSp]);

  const pid = who?.kind === 'known' ? who.id : null; const [rev, setRev] = useState(0);
  useEffect(() => {
    setBeside(null); if (!pid) return; let on = true;
    void poll(`/api/board?what=aside&id=${pid}&centre=${centre}`).then(async (r) => { const x = await r.json(); if (!on) return; if (r.ok) setBeside(x as Aside); else setError(x.error); }).catch(() => { if (on) setError('No connection. Try again.'); });
    return () => { on = false; };
  }, [pid, centre, rev]);
  useEffect(() => { const again = () => setRev((n) => n + 1); window.addEventListener('h1:changed', again); return () => window.removeEventListener('h1:changed', again); }, []);

  const next = useCallback(() => { setWho(null); setTyped(''); setFresh(NOBODY); setConcern(''); setHand(null); setPayer(''); setSource(from); setAnswer(first.week ? 'book' : 'list'); setReason(''); setError(null); clearPick(); setRound((n) => n + 1); }, [clearPick, first.week, from]);
  const pick = (o: FoundPatient) => { setError(null); setWho({ kind: 'known', id: o.person_id, name: o.name }); setTimeout(() => about.current?.focus(), 0); };
  const addNew = () => { setError(null); setFresh(fromTyped(typed)); setWho({ kind: 'new' }); };
  const name = who?.kind === 'known' ? who.name : who ? fresh.name.trim() : ''; const picked = ANSWERS.find((a) => a.key === answer)!; const dead = Boolean(beside?.person.died_on);

  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault(); const f = new FormData(e.currentTarget); const get = (k: string) => { const v = f.get(k); return typeof v === 'string' && v ? v : undefined; };
    if (!who) { setError('Who is calling? Find the patient or add a new one.'); whoBox.current?.scrollIntoView({ block: 'center' }); return; }
    if (answer === 'book' && !b.slot) { setError('Pick a doctor and a time, or pick another answer.'); return; }
    if (!concern.trim()) { setError('Write what the patient needs. The doctor and the next desk read it.'); about.current?.focus(); return; }
    const i: CallInput = { centre, ...(who.kind === 'known' ? { person: who.id } : { name: fresh.name, mobile: fresh.mobile, city: fresh.city, language: fresh.language, practice: fresh.practice }), concern, source, payer,
      speciality: hand ?? (answer === 'book' ? b.doc?.speciality_id : null) ?? guess?.speciality ?? undefined, answer, minutes: get('minutes'), came_by: get('came_by'), slot: b.slot || undefined, consultant: b.at?.doc, at: get('at'), reason: answer === 'no' ? reason : undefined, on: get('on'), note: get('note') };
    save(async () => {
      setError(null); const r = await takeCall(i);
      if (!r.done) { setError(r.error ?? 'The call could not be saved.'); if (answer === 'book' && r.refused) b.again(); return; }
      const t: Taken = { ...r.done, name, what: answer, at: answer === 'book' ? b.slot : i.at ?? null, doctor: answer === 'book' ? b.doc?.name ?? null : null };
      setTaken((x) => [t, ...x].slice(0, 8)); next(); void b.go(null); window.dispatchEvent(new Event('h1:changed')); top.current?.scrollIntoView({ block: 'start' });
    });
  };
  // The script says the doctor, the day and the time that are picked in the table.
  const say = first.script ? fillScript(first.script.body, { me: plain(first.script.me), doctor: b.doc?.name ?? null, day: b.slot ? onDay(b.slot) : null, time: b.slot ? clock(b.slot) : null }) : '';
  const other = (id: string) => { setCentre(id); clearPick(); void b.go(null, id); }; const known = Boolean(speciality || b.q || beside?.seen); const noDoctor = Boolean(speciality) && first.week !== null && !specs.some((s) => s.id === speciality);

  return (
    <div ref={top} className="scroll-mt-20">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">A patient is calling</h1><p className="text-grid text-slate-600">Any part can be filled first.</p>
        {first.centres.length > 1 ? <label className="ml-auto flex items-center gap-2 text-grid"><span className="text-slate-600">Hospital</span><select value={centre} onChange={(e) => other(e.target.value)} className={cx(field, '!w-40')} data-keep-words>{first.centres.map((c) => <option key={c.id} value={c.id}>{place(c.name)}</option>)}</select></label> : null}
        <Link href="/leads" className={cx(btn(), first.centres.length > 1 ? '' : 'ml-auto')}>All enquiries</Link></div>
      {taken[0] ? <Saved t={taken[0]} /> : null}
      <div className="mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem] lg:grid-rows-[auto_1fr]">
        <div ref={whoBox} className="min-w-0 scroll-mt-20">
          <Panel>
            {who === null ? <><PanelHead title="Who is calling?" /><FinderBox key={round} typed={typed} onType={(v) => { setTyped(v); setError(null); }} onPick={pick} onNew={addNew} autoFocus /></>
              : who.kind === 'known' ? (
                <><div className="flex items-start gap-3 p-3"><Face name={who.name} size="lg" /><div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words>{who.name}</h2><p className="text-xs text-slate-600" data-keep-words>{beside ? [sexAge(beside.person.age, beside.person.sex), beside.person.h1, beside.person.phones.map(phoneText).join(', '), beside.person.city].filter(Boolean).join(', ') : ' '}</p>
                  {beside?.person.card || dead ? <p className="mt-1 flex flex-wrap gap-1.5">{beside?.person.card ? <Chip tone="info"><span data-keep-words>{beside.person.card}</span></Chip> : null}{dead ? <Chip tone="bad">The patient has died</Chip> : null}</p> : null}</div>
                  <Link href={`/people/${who.id}`} className={btn()}>Chart</Link><button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Another patient</span></button></div>
                  {beside?.person.here ? <HereBar h={beside.person.here} talk={false} /> : null}</>
              ) : (<><PanelHead title="New patient"><button type="button" onClick={() => { setWho(null); setError(null); }} className={btn('quiet')}><X className="h-4 w-4" aria-hidden /><span>Back to the search</span></button></PanelHead>
                <NewPatientFields v={fresh} set={(v) => { setFresh(v); setError(null); }} onKnown={pick}><label className="flex min-h-9 items-center gap-2 text-grid text-slate-700 sm:col-span-2 xl:col-span-4"><input type="checkbox" checked={fresh.practice} onChange={(e) => setFresh({ ...fresh, practice: e.target.checked })} className="h-4 w-4 accent-teal-700" /><span>Only for practice, stays out of the reports</span></label></NewPatientFields></>)}
          </Panel>
        </div>
        <div className="min-w-0 space-y-3 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {who?.kind === 'known' && beside ? (
            <>{beside.step ? <div><p className="mb-1.5 text-grid font-semibold">Your desk has this waiting for the patient</p><StepAside id={beside.step} /></div> : null}
              <Panel><PanelHead title="Open for this patient" /><div className="px-2 pb-2">{beside.open.length > 0 ? <AlsoOpen rows={beside.open} person={who.id} /> : <p className="px-1 py-3 text-grid text-slate-600">Nothing is open for this patient.</p>}</div>
                {dead ? null : <div className="border-t border-line p-3"><p className="mb-2 text-xs text-slate-600">Is the call about one of these? Then no new enquiry is needed.</p><AskDesk person={who.id} centre={centre} /></div>}</Panel></>) : null}
          {first.script ? <><Panel className="max-lg:hidden"><details open={who?.kind !== 'known'}><SayHead /><Words body={say} /></details></Panel><Panel className="lg:hidden"><details><SayHead /><Words body={say} /></details></Panel></> : null}
          {taken.length > 0 ? <Panel><PanelHead title="Taken by you" note={<span data-keep-words>{taken.length}</span>} /><ul className="divide-y divide-line">{taken.map((t) => <li key={t.key}><Link href={`/leads/${t.lead}`} className="block px-3 py-1.5 hover:bg-slate-50"><span className="block truncate text-grid font-medium" data-keep-words>{t.name}</span><span className="block truncate text-xs text-slate-600"><span>{SAID[t.what]}</span>{t.at ? <span data-keep-words>, {dayWord(t.at)} {clock(t.at)}</span> : null}</span></Link></li>)}</ul></Panel> : null}
        </div>
        <form key={round} onSubmit={submit} className="min-w-0 space-y-3">
          <Panel>
            <div className="space-y-3 p-3">
              <div><label htmlFor="about" className="mb-1 block text-head font-semibold">What is it about?</label>
                <textarea id="about" ref={about} value={concern} onChange={(e) => { setConcern(e.target.value); setError(null); }} rows={2} maxLength={300} placeholder="In the patient's words: pain in the left knee for two months, wants to see a doctor" className={cx(field, '!h-auto min-h-[3.25rem] resize-y py-2 leading-snug')} />
                {guess && hand === null ? <p className="mt-1.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-grid text-ai-800" role="status"><BrainCircuit className="h-4 w-4 shrink-0" aria-hidden /><b className="font-semibold">{first.specialities.find((s) => s.id === guess.speciality)?.name}</b><span className="text-slate-700">{guess.fixed || !guess.inTen ? <><span>because of</span> <span data-keep-words>“{guess.word}”</span></> : <><span data-keep-words>{guess.inTen}</span> <span>of 10 patients who said</span> <span data-keep-words>“{guess.word}”</span> <span>went there</span></>}</span></p> : null}
                {noDoctor ? <p className="mt-1 text-grid text-amber-800">No doctor of this speciality has OPD at this hospital. All doctors are shown.</p> : null}</div>
              {urgent.length > 0 ? <div role="alert" className="flex items-start gap-2.5 rounded-md border border-red-300 bg-red-50 px-3 py-2.5 text-grid text-red-950"><Siren className="mt-0.5 h-5 w-5 shrink-0 text-red-700" aria-hidden /><div className="min-w-0"><p className="text-head font-semibold"><span>Could this be an emergency?</span> <span className="font-normal" data-keep-words>“{urgent.join('”, “')}”</span></p><p>Ask: is the patient awake, breathing well and not bleeding? If not, the patient comes to the emergency now, or they call 108.</p></div>{answer === 'emergency' ? null : <button type="button" onClick={() => { setAnswer('emergency'); setError(null); setTimeout(() => agreed.current?.scrollIntoView({ block: 'center' }), 0); }} className={cx(btn('plain', 'md'), 'ml-auto shrink-0 self-center !border-red-400 !text-red-800 hover:!bg-red-100 max-lg:h-11')}>Comes now</button>}</div> : null}
              <div className="grid gap-3 sm:grid-cols-3">
                <Field label="Speciality"><select value={speciality} onChange={(e) => setHand(e.target.value)} className={field}><option value="">Not sure yet</option>{first.specialities.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></Field>
                <Field label="How did they reach us?"><select value={source} onChange={(e) => setSource(e.target.value)} className={field}>{first.sources.map((s) => <option key={s.code} value={s.code}>{s.name}</option>)}</select></Field>
                <Field label="Who pays?"><select value={payer} onChange={(e) => setPayer(e.target.value)} className={field}><option value="">Not known</option>{Object.entries(PAYER).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field></div>
            </div>
          </Panel>
          <div ref={agreed} className="scroll-mt-20"><Panel>
            <fieldset className="p-3"><legend className="float-left mb-2 w-full text-head font-semibold">What was agreed?</legend>
              <div className="clear-both flex flex-wrap gap-1.5">{ANSWERS.filter((a) => a.key !== 'book' || first.week).map((a) => { const Icon = a.icon; const on = answer === a.key; return <button key={a.key} type="button" aria-pressed={on} onClick={() => { setAnswer(a.key); setError(null); }} className={cx(btn('plain', 'md'), 'max-lg:h-11 lg:px-2.5 lg:text-grid', a.key === 'emergency' && !on && '!border-red-300 !text-red-800 hover:!bg-red-50', on && (a.key === 'emergency' ? '!border-red-700 !bg-red-700 !text-white' : '!border-brand !bg-brand !text-white'))}><Icon className="h-4 w-4" aria-hidden /><span>{a.label}</span></button>; })}</div></fieldset>
            {answer === 'book' ? null : <div className="space-y-3 border-t border-line p-3">
              {answer === 'again' ? <WhenPick /> : null}
              {answer === 'no' ? <><Field label="Why?"><select value={reason} onChange={(e) => setReason(e.target.value)} className={field}><option value="">Pick the reason</option>{first.reasons.filter((r) => r.code !== 'QUESTION_ONLY').map((r) => <option key={r.code} value={r.code}>{r.name}</option>)}</select></Field>{first.reasons.find((r) => r.code === reason)?.needs_date ? <DayPick label="When should we call again?" from="tomorrow" quick={[{ label: 'In 2 weeks', days: 14 }, { label: 'In 1 month', days: 30 }, { label: 'In 3 months', days: 90 }]} /> : null}</> : null}
              {answer === 'list' ? <p className="text-grid text-slate-700">The enquiry goes to the call list now, with what you wrote above.</p> : null}
              {answer === 'emergency' ? <ComingFields /> : null}
              {answer === 'list' ? null : <Field label={answer === 'question' ? 'What was asked, and what did you answer?' : answer === 'emergency' ? 'What else should the emergency know?' : 'Note'}><input name="note" maxLength={answer === 'emergency' ? 120 : 500} autoComplete="off" className={field} /></Field>}</div>}
          </Panel></div>
          {answer === 'book' ? <><WeekPick b={b} wish={null} part={null} seen={beside?.seen ?? null} best={known ? undefined : false} /><Panel className="p-3"><Field label="Note for the doctor or the front desk"><input name="note" maxLength={500} autoComplete="off" className={field} /></Field></Panel></> : null}
          <div className="sticky bottom-0 z-20 flex flex-wrap items-center gap-3 rounded-lg border border-line bg-white p-3 shadow-[0_-4px_12px_rgba(15,23,42,0.06)] max-lg:bottom-[calc(56px+env(safe-area-inset-bottom))]">
            {error ? <p role="alert" className="w-full rounded-md bg-red-50 px-2.5 py-2 text-grid font-medium text-red-800">{error}</p> : null}
            <div className="min-w-0 flex-1 text-grid" aria-live="polite"><p className="truncate font-semibold">{name ? <span data-keep-words>{name}</span> : <span className="text-amber-800">Who is calling?</span>}</p>
              <p className="truncate text-slate-700">{answer !== 'book' ? <span>{picked.label}</span> : b.slot && b.doc ? <><DayName day={b.at!.day} /><span data-keep-words>, {clock(b.slot)}, {plain(b.doc.name)}</span></> : <span className="text-slate-600">{b.at ? 'Now pick the time.' : 'Pick a day beside a doctor, then the time.'}</span>}</p></div>
            <button type="submit" disabled={busy || dead} className={cx(btn('main', 'md'), 'px-5 max-lg:h-11', answer === 'emergency' && '!border-red-700 !bg-red-700 hover:!bg-red-800')}>{busy ? 'Saving' : picked.save}</button></div>
        </form>
      </div>
    </div>
  );
}

const SayHead = () => <summary className="flex min-h-11 cursor-pointer items-center px-3 text-head font-semibold xl:min-h-10">What to say</summary>;
const Words = ({ body }: { body: string }) => <div className="max-h-[26rem] overflow-y-auto px-3 pb-3 text-grid" tabIndex={0} role="group" aria-label="What to say" data-keep-words><KbBody body={body} small /></div>;

/** The call that was just saved, with the way back to it. */
function Saved({ t }: { t: Taken }) {
  return (
    <div role="status" className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid"><span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3.5 w-3.5" strokeWidth={3} /></span>
      <p className="min-w-0 flex-1"><b className="font-semibold">{SAID[t.what]}</b>: <span data-keep-words>{t.name}{t.h1 ? `, ${t.h1}` : ''}</span>{t.at ? <span data-keep-words>, {dayWord(t.at)} {clock(t.at)}</span> : null}{t.doctor ? <span data-keep-words>, {plain(t.doctor)}</span> : null}{t.stays ? <span className="block text-xs text-slate-700">What was planned for this patient stays as it is.</span> : t.again ? <span className="block text-xs text-slate-700">This patient had an open enquiry already. The call was added to it.</span> : null}</p>
      <Link href={t.appointment ? `/appointments/${t.appointment}` : `/leads/${t.lead}`} className={btn()}>{t.appointment ? 'Open the appointment' : 'Open the enquiry'}</Link></div>
  );
}
