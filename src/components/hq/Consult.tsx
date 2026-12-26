'use client';

import { useCallback, useEffect, useRef, useState, useTransition } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { BrainCircuit, Check, ChevronLeft, ChevronRight, UserRound, Video } from 'lucide-react';
import Link from '@/components/shared/Link';
import { AdviceForm } from '@/app/(staff)/opd/[id]/AdviceForm';
import { startVideo, visitStep, type OpdState } from '@/app/(staff)/opd/actions';
import { advisedWords, startFrom, type Brief, type ComingPage, type Person, type VisitPage } from '@/lib/doctor-day';
import { clock, dayMonth, dayWord, span } from '@/lib/due';
import { phoneText } from '@/lib/answers';
import { plain, sexAge, singular } from '@/lib/line';
import { testState, testToPlan, visitName, visitState, visitToPlan, VISIT_STATUS } from '@/lib/opd';
import { poll } from '@/lib/presence';
import { callWord } from '@/lib/video';
import { btn, Chip, cx, Face, type Tone } from './ui';

const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };
/** The words the booking puts in front are for the front desk; the doctor needs what comes after them. */
const reasonOf = (t: string) => t.replace(/^Come back to see .*?(?=Report to discuss)/, '').trim();

const K = ({ k, children }: { k: string; children: React.ReactNode }) => <div className="grid grid-cols-[88px_minmax(0,1fr)] gap-x-2 px-3 py-1.5"><dt className="text-slate-600">{k}</dt><dd className="min-w-0">{children}</dd></div>;
/** Where a test stands, for the doctor who asked for it. */
function testMark(t: NonNullable<Brief['tests']>[number]): [string, Tone, string?] {
  if (t.status === 'reported') return t.critical ? ['Critical', 'bad', dayWord(t.done)] : ['New report', 'warn', dayWord(t.done)];
  if (t.status === 'seen' || t.status === 'closed') return ['Seen', 'good', dayMonth(t.done ?? t.on)];
  if (t.status === 'declined') return ['Does not want it', 'bad', t.reason];
  if (t.status === 'taken') return ['Report awaited', 'none'];
  if (t.status === 'ordered') return ['To do now', 'none'];
  return t.plan_on ? ['Coming for it', 'none', dayWord(t.plan_on)] : ['Not done yet', 'warn', dayMonth(t.on)];
}

/** What to know before the patient walks in: why they come, what was said last time, and what became of it. */
export function Story({ b, person, onOpen, className, desk }: { b: Brief; person: string; /** Opens a report or a case beside the visit. Without it the lines are plain. */ onOpen?: (id: string) => void; className?: string; /** At the front desk: no doctor is chosen yet, and why the patient comes is asked right there. */ desk?: boolean }) {
  const [more, setMore] = useState(false); const why = [b.reason, b.note ? reasonOf(b.note) : undefined, b.said].filter((x, i, all): x is string => Boolean(x) && all.indexOf(x) === i); const tests = b.tests ?? []; const shown = more ? tests : tests.slice(0, 4); const l = b.last; const words = l ? advisedWords(l) : [];
  return (
    <div className={className}>
      <dl className="divide-y divide-line text-grid leading-snug">
        {desk && why.length === 0 ? null : <K k={desk ? 'Asked for' : 'Comes for'}>{why.length > 0 ? why.map((w, i) => <span key={w} className={cx('block', i === 0 && 'font-semibold')} data-keep-words>{w}</span>) : <span className="text-slate-600">{b.type ?? 'Not written down'}</span>}{b.said_on || b.source ? <span className="block text-xs text-slate-600">{b.said_on ? <><span>Enquiry of</span> <span data-keep-words>{dayMonth(b.said_on)}</span></> : <span>Enquiry</span>}{b.source ? <>, <span>{b.source}</span></> : null}</span> : null}</K>}
        <K k="Visits">{b.visits === 0 ? <span className="font-medium">First visit to Health1</span> : <span><b className="font-semibold" data-keep-words>{b.visits}</b> <span>{b.visits === 1 ? 'visit before' : 'visits before'}</span>{desk ? null : <>, <b className="font-semibold" data-keep-words>{b.with_me}</b> <span>with this doctor</span></>}</span>}{b.missed ? <span className="block text-xs text-amber-800"><span data-keep-words>{b.missed}</span> <span>{b.missed === 1 ? 'appointment missed this year' : 'appointments missed this year'}</span></span> : null}</K>
        {l ? <K k="Last visit"><span className="block font-medium" data-keep-words>{dayMonth(l.day)}{l.doctor ? `, ${plain(l.doctor)}` : ''}</span>{words.length > 0 ? <span className="block">{words.map((w, i) => <span key={w.label}>{i > 0 ? '; ' : ''}<span>{w.label}</span>{w.names ? <>: <span data-keep-words>{w.names}</span></> : null}</span>)}</span> : null}{l.back_on ? <span className="block"><span>Asked to come back</span> <span data-keep-words>{dayMonth(l.back_on)}</span></span> : null}{l.note ? <span className="mt-0.5 block border-l-2 border-slate-300 pl-2 text-slate-700" data-keep-words>{l.note}</span> : null}</K> : null}
        {tests.length > 0 ? <K k="Tests"><ul className="space-y-1">{shown.map((t) => { const [w, tone, rest] = testMark(t); const can = onOpen && t.status === 'reported'; const body = <><span className="min-w-0 flex-1 truncate font-medium" data-keep-words>{t.name}</span>{rest ? <span className="shrink-0 text-xs text-slate-600" data-keep-words>{rest}</span> : null}<Chip tone={tone}><span>{w}</span></Chip></>; return <li key={t.id}>{can ? <button type="button" onClick={() => onOpen(`order:${t.id}`)} className="-mx-1.5 flex w-[calc(100%+0.75rem)] items-center gap-2 rounded px-1.5 py-0.5 text-left hover:bg-slate-100 max-lg:min-h-10">{body}<ChevronRight className="-ml-1 h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /></button> : <span className="flex items-center gap-2 py-0.5">{body}</span>}{t.note ? <span className="block text-xs text-slate-600" data-keep-words>{t.note}</span> : null}</li>; })}</ul>{tests.length > shown.length ? <button type="button" onClick={() => setMore(true)} className="mt-1 text-xs font-medium text-teal-800 underline underline-offset-2 max-lg:min-h-10"><span>Show more</span> <span data-keep-words>({tests.length - shown.length})</span></button> : null}</K> : null}
        {b.case ? <K k="Advised"><span className="block font-semibold" data-keep-words>{b.case.what}</span><span className="block text-xs text-slate-600"><span data-keep-words>{dayMonth(b.case.on)}{b.case.doctor ? `, ${plain(b.case.doctor)}` : ''}</span>{b.case.plan_on ? <>. <span>Comes in</span> <span data-keep-words>{dayWord(b.case.plan_on)}</span></> : b.case.state ? <>. <span>{b.case.state}</span>{b.case.state_on ? <span data-keep-words> {dayMonth(b.case.state_on)}</span> : null}</> : null}</span></K> : null}
        {b.stay?.inside ? <K k="In bed"><span className="font-medium"><span>Since</span> <span data-keep-words>{dayMonth(b.stay.from)}{b.stay.doctor ? `, ${plain(b.stay.doctor)}` : ''}</span></span></K> : null}
        {b.ops?.length ? <K k="Operations"><ul>{b.ops.map((o) => <li key={o.on} data-keep-words><span className="font-medium">{o.what}</span> <span className="text-xs text-slate-600">{dayMonth(o.on)}{o.doctor ? `, ${plain(o.doctor)}` : ''}</span></li>)}</ul></K> : b.stay && !b.stay.inside ? <K k="Last stay"><span data-keep-words><span className="font-medium">{b.stay.what ?? dayMonth(b.stay.from)}</span> <span className="text-xs text-slate-600">{dayMonth(b.stay.from)}{b.stay.to ? ` - ${dayMonth(b.stay.to)}` : ''}{b.stay.doctor ? `, ${plain(b.stay.doctor)}` : ''}</span></span></K> : null}
        {b.sent_by ? <K k="Sent by"><span data-keep-words>{[b.sent_by.name, b.sent_by.place].filter(Boolean).join(', ')}</span></K> : null}
        {b.papers ? <K k="Papers"><Link href={`/people/${person}?tab=papers`} className="font-medium text-teal-800 underline-offset-4 hover:underline"><span data-keep-words>{b.papers}</span> <span>{b.papers === 1 ? 'document' : 'documents'}</span></Link></K> : null}
      </dl>
      {b.watch?.length ? <div className="border-t border-ai-200 bg-ai-50 px-3 py-2 text-grid leading-snug"><p className="flex items-center gap-1.5 font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>Worth asking today</span></p><ul className="mt-1 space-y-0.5">{b.watch.slice(0, 3).map((w) => <li key={w.text} className="flex gap-1.5"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ai-600" aria-hidden /><span>{singular(w.text)}</span></li>)}</ul></div> : null}
    </div>
  );
}

function Head({ p, chips, children, onClose, back }: { p: Person; chips: React.ReactNode; children?: React.ReactNode; onClose?: () => void; back?: string }) {
  const H = onClose ? 'h2' : 'h1'; // On a page of its own the patient's name is its title.
  return (
    <div className="border-b border-line">
      {onClose ? <button type="button" onClick={onClose} className="flex h-11 items-center gap-1 pl-1.5 pr-3 text-head font-medium text-teal-800 xl:hidden"><ChevronLeft className="h-5 w-5" aria-hidden /><span>{back ?? 'My day'}</span></button> : null}
      <div className="flex flex-wrap items-start gap-3 p-3 max-xl:pt-1"><Face name={p.name} size="lg" />
        <div className="min-w-0 flex-[1_1_12rem]"><H className="text-name font-semibold leading-tight" data-keep-words>{p.name}</H><p className="text-xs text-slate-600"><span data-keep-words>{[sexAge(p.age, p.sex), p.h1, p.city].filter(Boolean).join(', ')}</span>{p.language ? <>, <span>{LANG[p.language]}</span></> : null}</p><p className="mt-1 flex flex-wrap gap-1.5">{chips}</p></div>
        <Link href={`/people/${p.id}`} className={cx(btn('plain', 'md'), 'sm:order-3')} aria-label="Chart"><UserRound className="h-4 w-4" aria-hidden /><span className="max-sm:hidden">Chart</span></Link>{children ? <div className="max-sm:w-full sm:order-2">{children}</div> : null}</div>
    </div>
  );
}

const Press = ({ children, kind }: { children: React.ReactNode; kind: 'main' | 'plain' }) => { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn(kind, 'md'), 'w-full')}>{pending ? 'Saving' : children}</button>; };
/** Calls the patient in: the waiting-room screen shows the token. */
export function CallIn({ visit, kind = 'main', onDone, children }: { visit: string; kind?: 'main' | 'plain'; onDone: () => void; children: React.ReactNode }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {}); const done = useRef(onDone); done.current = onDone;
  useEffect(() => { if (state.ok) done.current(); }, [state.ok]);
  return <form action={action}><input type="hidden" hidden name="visit_id" value={visit} /><input type="hidden" hidden name="step" value="called_in" /><Press kind={kind}>{children}</Press>{state.error ? <p role="alert" className="mt-1 max-w-48 text-xs text-red-800">{state.error}</p> : null}</form>;
}

/** Two small steps while the doctor waits for a patient who was called: the screen in the waiting room shows and sounds the token again, or the next patient comes first. */
export function NotComing({ visit, onAgain, onAway }: { visit: string; onAgain: () => void; onAway: () => void }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {}); const what = useRef(''); const go = useRef({ onAgain, onAway }); go.current = { onAgain, onAway };
  useEffect(() => { if (state.ok) (what.current === 'not_here' ? go.current.onAway : go.current.onAgain)(); }, [state.ok]);
  return <form action={(f) => { what.current = String(f.get('step')); action(f); }}><input type="hidden" hidden name="visit_id" value={visit} /><div className="flex gap-1.5"><Small value="called_again">Call again</Small><Small value="not_here">Not here</Small></div>{state.error ? <p role="alert" className="mt-1 max-w-48 text-xs text-red-800">{state.error}</p> : null}</form>;
}
const Small = ({ children, value }: { children: React.ReactNode; value: string }) => { const { pending, data } = useFormStatus(); return <button type="submit" name="step" value={value} disabled={pending} className={cx(btn('plain', 'md'), 'max-lg:h-11')}>{pending && data?.get('step') === value ? 'Saving' : children}</button>; };

/** Into the video call. The call opens in a window of its own, from a real link, so that no browser holds it back; the visit begins here with the same tap. Without a link the visit only begins. */
function StartVideo({ id, url, onStart, children, kind = 'main' }: { id: string; url: string | null; onStart: (visit: string) => void; children: string; kind?: 'main' | 'plain' }) {
  const [busy, go] = useTransition(); const [error, setError] = useState<string | null>(null); const look = cx(btn(kind, 'md'), 'max-lg:h-11 max-sm:w-full');
  const start = () => go(async () => { setError(null); const r = await startVideo(id); if (r.visit) onStart(r.visit); else setError(r.error ?? 'The visit could not be started.'); });
  return <div>{url ? <a href={url} target="_blank" rel="noreferrer" onClick={start} className={look}><Video className="h-4 w-4" aria-hidden /><span>{children}</span></a> : <button type="button" onClick={start} disabled={busy} className={look}><Video className="h-4 w-4" aria-hidden /><span>{busy ? 'Saving' : children}</span></button>}{error ? <p role="alert" className="mt-1 max-w-56 text-xs text-red-800">{error}</p> : null}</div>;
}
/** The doctor is in the call and nobody else is: the booking stands again, and the front desk sees it. */
function NotInCall({ visit, onAway }: { visit: string; onAway: () => void }) {
  const [state, action] = useFormState<OpdState, FormData>(visitStep, {}); const go = useRef(onAway); go.current = onAway;
  useEffect(() => { if (state.ok) go.current(); }, [state.ok]);
  return <form action={action}><input type="hidden" hidden name="visit_id" value={visit} /><Small value="not_here">Not in the call</Small>{state.error ? <p role="alert" className="mt-1 max-w-48 text-xs text-red-800">{state.error}</p> : null}</form>;
}
/** What to know about the call before it begins. */
function CallNote({ k }: { k: NonNullable<ComingPage['call']> }) {
  const box = 'border-t border-line px-3 py-3 text-grid text-slate-700';
  if (!k.open) return <p className={box}><span>The call opens at</span> <b className="font-semibold" data-keep-words>{clock(k.opens_at)}</b>. <span>The advice opens with it.</span>{k.made_at ? null : <span className="mt-1 block font-medium text-amber-800">No call link yet. The front desk makes it.</span>}</p>;
  if (!k.made_at) return <p className={box}><span className="block font-medium text-amber-800">No call link was made for this visit.</span>{k.phone ? <><span>Call the patient on</span> <a href={`tel:${k.phone}`} className="font-semibold text-teal-800 underline-offset-4 hover:underline" data-keep-words>{phoneText(k.phone)}</a>. </> : null}<span>Start the visit to write the advice.</span></p>;
  if (k.joined_at) return <p className={cx(box, 'bg-teal-50 text-teal-950')}><span>The patient has been in the call since</span> <b className="font-semibold" data-keep-words>{clock(k.joined_at)}</b>.</p>;
  if (k.missed_at) return <p className={box}><span>You were in the call at</span> <span data-keep-words>{clock(k.missed_at)}</span>. <span>The patient was not there.</span> {k.phone ? <><span>Call the patient on</span> <a href={`tel:${k.phone}`} className="font-semibold text-teal-800 underline-offset-4 hover:underline" data-keep-words>{phoneText(k.phone)}</a>, <span>or ask the front desk to send a new link.</span></> : <span>The front desk can phone and send a new link.</span>}</p>;
  return <p className={box}>The patient has not joined yet. The advice opens as soon as you start.</p>;
}

/** What was advised, and what every desk has made of it so far. */
export function Advised({ d, onEdit }: { d: VisitPage; onEdit?: () => void }) {
  const v = d.visit; const open = v.status !== 'left' && v.status !== 'cancelled';
  const rows = [...(d.case ? [{ id: d.case.id, what: d.case.what ?? 'Admission', word: d.case.counsellor ? 'Counsellor' : 'A counsellor takes it from here', rest: d.case.counsellor ?? '', left: false }] : []), ...d.tests.map((t) => ({ id: t.id, what: t.name, ...testState(t), left: testToPlan(t) })), ...d.visits.map((x) => ({ id: x.id, what: visitName(x), ...visitState(x), left: visitToPlan(x) }))]; const left = rows.filter((r) => r.left).length;
  return (
    <div className="p-3">
      <h3 className="text-head font-semibold">What you advised</h3>
      {rows.length > 0 ? <ul className="mt-1.5 divide-y divide-line rounded-md border border-line text-grid">{rows.map((r) => <li key={r.id} className="flex items-center gap-2.5 px-2.5 py-2"><span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border', r.left ? 'border-amber-500 bg-amber-50' : 'border-brand bg-brand text-white')} aria-hidden>{r.left ? null : <Check className="h-3 w-3" strokeWidth={3} />}</span><span className="min-w-0 flex-1 font-medium" data-keep-words>{r.what}</span><span className={cx('text-right text-xs', r.left ? 'text-amber-800' : 'text-slate-600')}><span>{r.word}</span>{r.rest ? <span data-keep-words> {plain(r.rest)}</span> : null}</span></li>)}</ul> : <p className="mt-1 text-grid">{v.outcome}</p>}
      {v.note ? <p className="mt-2 border-l-2 border-slate-300 pl-2 text-grid text-slate-700" data-keep-words>{v.note}</p> : null}
      <p className="mt-2 text-xs text-slate-600">{open && left > 0 ? <span>The front desk plans these with the patient.</span> : null}{v.advised_by ? <> <span>Written by</span> <span data-keep-words>{plain(v.advised_by)}{v.advised_at ? `, ${dayWord(v.advised_at)}, ${clock(v.advised_at)}` : ''}</span></> : null}</p>
      {open && d.can_advise && onEdit ? <button type="button" onClick={onEdit} className={cx(btn('plain', 'md'), 'mt-3')}>Correct the advice</button> : null}
    </div>
  );
}

/**
 * One patient of the doctor's OPD: the story on top (beside it on a wide page), and the advice. What is ticked stays while the doctor looks at another
 * patient; the list is read again after every save.
 */
export function Consult({ id, first, wide, rev = 0, next: listNext, onSaved, onCalled, onDraft, onOpen, onClose }: { /** opd:… or appointment:… */ id: string; first?: VisitPage; wide?: boolean; rev?: number; /** Who is next, when the list beside it knows better than the visit. */ next?: { id: string; token: number } | null; onSaved: (called: string | null, name: string) => void; onCalled: () => void; onDraft?: (on: boolean) => void; onOpen?: (id: string) => void; onClose?: () => void }) {
  const [kind, sid] = id.split(':'); const [d, setD] = useState<VisitPage | null>(first ?? null); const [c, setC] = useState<ComingPage | null>(null); const [bad, setBad] = useState<string | null>(null); const [edit, setEdit] = useState(false); const [again, setAgain] = useState(false); const had = useRef(Boolean(first));
  const load = useCallback(async () => {
    try { const r = await poll(`/api/board?what=${kind === 'opd' ? 'visit' : 'coming'}&id=${sid}`); const x = await r.json(); if (!r.ok) { if (!had.current) setBad(x.error ?? 'This patient could not be loaded.'); return; } had.current = true; setBad(null); if (kind === 'opd') setD(x as VisitPage); else setC(x as ComingPage); } catch { if (!had.current) setBad('No connection. Try again.'); }
  }, [kind, sid]);
  useEffect(() => { if (!first || rev > 0) void load(); }, [load, rev, first]);
  // Before a video call: when it opens, and when the patient has come into it, shows without a tap.
  const calling = Boolean(c?.call); useEffect(() => { if (!calling) return; const t = setInterval(() => void load(), 30_000); return () => clearInterval(t); }, [calling, load]);
  const begun = (visit: string) => { onOpen?.(`opd:${visit}`); onCalled(); };
  if (bad) return <div className="p-4 text-head text-slate-700"><p>{bad}</p><button type="button" onClick={() => void load()} className={cx(btn(), 'mt-3')}>Try again</button></div>;
  if (c) return (
    <div><Head p={c.person} onClose={onClose} chips={<><Chip tone={c.appointment.confirmed ? 'good' : 'none'}><span>{c.appointment.confirmed ? 'Confirmed for' : 'Booked for'}</span> <span data-keep-words>{clock(c.appointment.at)}</span></Chip>{c.call ? <Chip tone={callWord(c.call).tone}><span>{callWord(c.call).word === 'Video' ? 'Video visit' : callWord(c.call).word}</span></Chip> : null}{c.brief.visits === 0 ? <Chip tone="info"><span>New patient</span></Chip> : null}{c.person.tier ? <Chip><span>{c.person.tier}</span></Chip> : null}</>}>{c.call?.open && c.call.may ? <StartVideo id={c.appointment.id} url={c.call.url} onStart={begun}>{c.call.url ? 'Start the video call' : 'Start the visit'}</StartVideo> : null}</Head>
      <Story b={c.brief} person={c.person.id} onOpen={onOpen} />{c.call ? <CallNote k={c.call} /> : <p className="border-t border-line px-3 py-3 text-grid text-slate-600">Not here yet. The advice opens when the front desk checks the patient in.</p>}</div>);
  if (!d) return <div className="space-y-3 p-4" aria-busy="true"><div className="flex gap-3"><span className="h-[46px] w-[46px] animate-pulse rounded-full bg-slate-100" /><span className="mt-1 h-9 w-56 animate-pulse rounded bg-slate-100" /></div>{[80, 95, 60, 88].map((w) => <div key={w} className="h-4 animate-pulse rounded bg-slate-100" style={{ width: `${w}%` }} />)}</div>;
  const v = d.visit; const waits = v.status === 'waiting' || v.status === 'vitals_done'; const open = v.status !== 'left' && v.status !== 'cancelled'; const next = listNext === undefined ? d.next ?? null : listNext;
  const form = open && d.can_advise && (!v.advised || edit); const b = d.brief ?? { visits: 0, with_me: 0 };
  return (
    <div>
      <Head p={d.person} onClose={onClose} chips={<>{v.video ? <Chip tone={v.status === 'in_consult' ? 'good' : 'none'}><Video className="h-3 w-3" aria-hidden /><span>Video visit</span></Chip> : <Chip tone={v.status === 'in_consult' ? 'good' : 'none'}><span>Token</span> <b className="font-bold" data-keep-words>{v.token}</b></Chip>}{b.visits === 0 ? <Chip tone="info"><span>New patient</span></Chip> : null}{v.video ? waits ? <Chip tone="warn"><span>Was in the call at</span> <span data-keep-words>{clock(v.arrived_at)}</span></Chip> : null : <Chip tone={waits && Date.now() - Date.parse(v.arrived_at) > 45 * 60_000 ? 'bad' : 'none'}><span>{waits ? 'Waiting' : v.called_at ? 'Waited' : VISIT_STATUS[v.status]}</span>{waits || v.called_at ? <span data-keep-words> {span(Math.max(0, (waits ? Date.now() : Date.parse(v.called_at as string)) - Date.parse(v.arrived_at)))}</span> : null}</Chip>}{waits && v.missed_call_at ? <Chip tone="warn"><span>Called, and not there</span></Chip> : v.status === 'vitals_done' ? <Chip><span>Vitals done</span></Chip> : null}{d.person.tier ? <Chip><span>{d.person.tier}</span></Chip> : null}{open && !v.today ? <Chip tone="bad"><span>Not finished on</span> <span data-keep-words>{dayMonth(v.day)}</span></Chip> : null}{v.practice ? <Chip><span>Practice</span></Chip> : null}</>}>
        {v.video ? open && !v.advised && v.today && v.appointment_id ? <div className="flex flex-wrap gap-1.5">{v.call_url ? <StartVideo id={v.appointment_id} url={v.call_url} onStart={begun} kind={waits ? 'main' : 'plain'}>{waits ? 'Start the video call' : 'Open the call again'}</StartVideo> : null}{v.status === 'in_consult' ? <NotInCall visit={v.id} onAway={() => { onCalled(); onOpen?.(`appointment:${v.appointment_id}`); }} /> : null}</div> : null : waits && !v.advised ? <CallIn visit={v.id} onDone={() => { setD({ ...d, visit: { ...v, status: 'in_consult', called_at: new Date().toISOString(), missed_call_at: null } }); onCalled(); }}>Call in</CallIn> : v.status === 'in_consult' && !v.advised && v.today ? <NotComing visit={v.id} onAgain={() => { setAgain(true); setD({ ...d, visit: { ...v, recalled_at: new Date().toISOString() } }); onCalled(); }} onAway={() => { setAgain(false); setD({ ...d, visit: { ...v, status: v.vitals_at ? 'vitals_done' : 'waiting', called_at: null, recalled_at: null, missed_call_at: new Date().toISOString() } }); onCalled(); if (next && next.id !== v.id) onOpen?.(`opd:${next.id}`); }} /> : null}</Head>
      {again && v.status === 'in_consult' ? <p role="status" className="border-b border-line bg-teal-50 px-3 py-1.5 text-grid text-teal-950">The token shows in the waiting room again.</p> : null}
      <div className={wide ? 'grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_400px] lg:divide-x lg:divide-line' : 'grid min-[1720px]:grid-cols-[minmax(0,1fr)_380px] min-[1720px]:divide-x min-[1720px]:divide-line'}>
        <div className={cx('border-line', wide ? 'lg:order-2 max-lg:border-b' : 'min-[1720px]:order-2 max-[1719px]:border-b')}><Story b={b} person={d.person.id} onOpen={onOpen} /></div>
        <div className="min-w-0">{form ? <div className="px-3 pt-3"><h3 className="mb-2 text-head font-semibold">What did you advise?<span className="ml-2 font-normal text-slate-600">Each part goes to its own desk by itself.</span></h3>
          <AdviceForm key={v.id} visit={v.id} common={d.common_tests} kinds={d.kinds} doctors={d.doctors.filter((x) => x.id !== v.consultant_id)} doctorName={plain(v.doctor)} start={v.advised ? startFrom(d) : null} here={{ next: edit ? null : next, onDraft, onSaved: (called) => { setEdit(false); onDraft?.(false); void load(); onSaved(called, d.person.name); } }} /></div>
          : v.advised ? <Advised d={d} onEdit={() => setEdit(true)} /> : <p className="p-3 text-grid text-slate-600">{v.unseen_at ? (v.video ? 'The patient waited in the video call and did not speak with you. The call centre gives a new time.' : 'The patient left without seeing you. The call centre gives a new time.') : 'This visit is closed.'}</p>}</div>
      </div>
    </div>
  );
}
