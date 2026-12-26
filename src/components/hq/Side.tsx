'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { ArrowRight, BrainCircuit, Check, ClipboardList, Copy, MessageCircle, Phone, Siren, SkipForward, UserRound, X } from 'lucide-react';
import Link from '@/components/shared/Link';
import { DayPick, Note, Problem, ReasonPick, Save, SlotPicker, WhenPick } from '@/components/line/pick';
import { KbBody } from '@/components/staff/KbBody';
import { scriptOf } from '@/lib/script';
import { saveCallHere, tickHere } from '@/app/(staff)/queue-actions';
import { OPINION_ADVICE } from '@/lib/opinion';
import { AGAIN, answersFor, EMERGENCY, NO_ANSWER, phoneText, type Answer, type Card } from '@/lib/answers';
import { clock, dayMonth, daysFrom, dayWord, dueOf } from '@/lib/due';
import { formatRupees, formatRupeesShort } from '@/lib/format';
import { PAYER, place, plain, placeOnLine, sexAge, singular, stageLabel, type Here, type QueueRow } from '@/lib/line';
import { myTurn } from '@/lib/my-turn';
import { watchAt } from '@/lib/watch';
import { actionFor, CALLS, kindHref } from '@/lib/work';
import type { DoState } from '@/app/(staff)/do/actions';
import type { Step } from '@/lib/ai';
import { AlsoOpen } from './AlsoOpen';
import { RegisterFields } from './RegisterFields';
import { Troubles } from './Troubles';
import { ComingFields } from './Coming';
import { WorkTitle } from './Grid';
import { StateLine, Wish } from './Wish';
import { HereBar, Wanted } from './Here';
import { MiniLine } from './Line';
import { PreparedStep } from './Prepared';
import { DiedLine } from './Died';
import { DeskSteps, freshMemory, type MyStep, type PaperPlaces } from './DeskSteps';
import { Basics, hasStep, StepBox, type Facts } from './StepBox';
import { LogText, lookOf } from './Timeline';
import { btn, Chip, cx, Face, Of, Risk } from './ui';
import { WhoIsIt } from './WhoIsIt';

import type { LogItem } from '@/lib/patient-chart';

type Reason = { code: string; text: string; points: number; advice: string | null };
export type SideData = {
  person: { id: string; name: string; h1: string; age: number | null; sex: string | null; lang: string | null; area: string | null; city: string | null; phones: string[]; masked: string | null; ticket: string | null; card: string | null; died_on?: string | null; /** In the hospital at this moment. */ here?: (Here & { status?: string; ward?: string }) | null } | null; /** Desks that want to speak to a patient who is in the OPD or in a bed. */ calls?: { desk: string; staff: string | null }[] | null;
  row: { kind: string; sid: string; stop: string; stage: string; what: string | null; doctor: string | null; centre: string; state: string | null; state_on: string | null; plan_on: string | null; at: string | null; since: string | null; payer_type: string | null; payer: string | null; value: number | null; risk: number; reasons: Reason[]; last: string | null; case_id: string | null; open: boolean } | null;
  task: { id: string; code: string; title: string; type: string; desk: string | null; staff: string | null; due: string | null; tries: number; mine: boolean; person_id: string | null; subject_type: string | null; subject_id: string | null; note: string | null; /** For work without a patient: which warning it answers, and who gave it. */ about?: string | null; by?: string | null } | null;
  others: { kind: string; sid: string; stop: string; stage: string; what: string | null; due: string | null; late: boolean; desk: string | null; doctor?: string | null; token?: number | null; plan_on: string | null; at: string | null }[];
  ticks: Record<string, string> | null; log: LogItem[]; card?: Card; ai?: Step[]; /** Everything the desk has to do for this patient. */ mine?: MyStep[]; papers?: PaperPlaces; /** Another step of this person for the same patient, for after a save. */ go_on?: string | null;
} & Facts;
/** Work whose button is already in the box of the next step. */
const IN_BOX = new Set(['DIAGNOSTIC_ORDER', 'TEST_SEE', 'ADMIT_TO_BED', 'WARD_ACCEPT', 'DISCHARGE_STEP', 'DISCHARGE_LEAVE', 'CASHLESS_SEND', 'CASHLESS_QUERY', 'CASHLESS_CHASE', 'OPD_ADVICE_MISSING', 'EXIT_PLAN', 'CRITICAL_RESULT', 'HC_REPORT', 'HOMECARE_ACCEPT', 'HOMECARE_VISIT', 'HOMECARE_CALL', 'SO_ASSIGN', 'SO_OPINION', 'EMERGENCY_COMING', 'VIDEO_LINK']);
const LANG: Record<string, string> = { gu: 'Speaks Gujarati', hi: 'Speaks Hindi', en: 'Speaks English' };
const TICKS: [string, string][] = [['estimate', 'Cost agreed'], ['insurance', 'Insurance'], ['fitness', 'Fitness'], ['papers', 'Papers and consent'], ['theatre', 'Theatre'], ['room', 'Bed'], ['told', 'Patient told']];
/** Rows that are about the place itself: there it is no news that the patient is in the house. */
const IN_HOUSE = new Set(['opd', 'stay', 'home', 'theatre', 'chair', 'daycare', 'health_check']);
const TICK_WORD: Record<string, string> = { done: 'done', doing: 'under way', open: 'open', na: 'not needed', stop: 'stopped' };
/** The number for WhatsApp, without the plus sign. */
const wa = (m: string) => `https://wa.me/${m.replace(/\D/g, '')}`;

/**
 * The chosen patient beside the list: who, why they are at the top, what to do now, the call itself, and what was said before.
 * Saving a step brings up the desk's next step for the same patient, and after the last one the next patient.
 */
export function Side({ id, row, run, rev = 0, bare = false, alone = false, room, onClose, onSaved, onSkip, onOpen }: { /** On the page of an operation: its papers, cost and dates stand on the page, so the panel shows only the step itself and points to the part. */ room?: { id: string; go: (href: string) => void }; id: string; row: QueueRow | null; run: boolean; rev?: number; /** On the chart, where the page itself already says who the patient is and what happened. */ bare?: boolean; /** On the page of this very thing: what it is about stands in the head of the page. */ alone?: boolean; onClose: () => void; /** With the task that was finished. */ onSaved: (task?: string) => void; onSkip: () => void; /** Brings up another step of the same patient. */ onOpen: (id: string) => void }) {
  const [d, setD] = useState<SideData | null>(null); const [gone, setGone] = useState<string | null>(null); const [all, setAll] = useState(false); const [wait, setWait] = useState(false); const box = useRef<HTMLElement>(null); const seen = useRef<string | null>(null); const had = useRef(false); const memory = useRef(freshMemory()); const acted = useRef(false); const next = useRef(onOpen); next.current = onOpen; const saved = (task?: string) => { acted.current = true; onSaved(task); };
  useEffect(() => {
    // The panel belongs to one patient: while the next step loads, the last one stays; when nothing is left for this desk, it says so.
    let on = true; setGone(null); if (seen.current !== id) { box.current?.scrollTo(0, 0); setWait(true); } seen.current = id;
    fetch(`/api/side?id=${encodeURIComponent(id)}`, { cache: 'no-store' }).then(async (r) => { const x = await r.json(); if (!on) return; setWait(false); if (r.ok && !x.none) { had.current = true; setAll(false); const m = x as SideData; setD(m); if (acted.current && m.go_on && !m.mine?.length && !m.task?.mine && !m.row?.open) { acted.current = false; next.current(m.go_on); } } else if (had.current && x.none) setAll(true); else setGone(x.error ?? 'This patient could not be loaded.'); }).catch(() => { if (on) { setWait(false); setGone('No connection. Try again.'); } });
    return () => { on = false; };
  }, [id, rev]);
  const paper = d?.task?.code === 'CHECKLIST_ITEM'; const mine = all ? [] : (d?.mine ?? []).filter((m) => !(d?.home && (m.code === 'DISCHARGE_STEP' || m.code === 'DISCHARGE_LEAVE')));
  const pe = d?.person; const name = pe?.name ?? row?.name ?? ''; /** Work that is about no patient: an action of the meeting, a contract, a bed to clean. */ const nobody = !name && (d ? !d.person && Boolean(d.task) : Boolean(row && !row.pid)); const call = d?.card && d.task?.mine && (CALLS as readonly string[]).includes(d.task.code) ? d.card : null; const phone = pe?.phones[0] ?? null;
  const naming = Boolean(d?.task?.mine && d.task.code === 'WHO_IS_IT' && pe); const boxed = Boolean(d?.task && IN_BOX.has(d.task.code) && (d.order || d.stay || d.home || d.insurance || d.visit || d.check || d.care || d.opinion || d.coming || d.appointment?.video));
  const act = d?.task && paper && d.papers && !room ? { verb: 'All papers', href: `/cases/${d.papers.case.id}/checklist`, tick: undefined } : d?.task && !call && !boxed && !naming ? actionFor({ task_id: d.task.id, code: d.task.code, subject_type: d.task.subject_type, subject_id: d.task.subject_id, person_id: d.task.person_id }) : null; const save = () => saved(d?.task?.id);
  const desk = d ? <DeskSteps papers={!room} steps={mine} places={d.papers} lead={paper || !d.task ? null : d.task.id} memory={memory.current} request={all ? null : d.insurance?.id ?? null} onOpen={onOpen} onSaved={saved} /> : null;
  const reasons = d?.row?.reasons ?? (row?.why ? [{ code: '', text: row.why, points: 0, advice: null }] : []); const advice = Array.from(new Set(reasons.map((r) => r.advice).filter(Boolean))).slice(0, 2) as string[]; const over = all || (d?.row ? !d.row.open : false); const rest = over || (acted.current && d !== null && mine.length === 0 && !d.task?.mine && !myTurn(d)); const steps = (d?.ai ?? []).filter((x) => x.line === id || (d?.row && x.stop === d.row.stop)); const due = over ? null : dueOf(d?.task?.due ?? row?.due);
  return (
    <aside ref={box} aria-label={name || 'Details'} className={bare ? 'overflow-hidden rounded-lg border border-line bg-white' : 'fixed inset-0 z-40 overflow-y-auto bg-white xl:sticky xl:inset-auto xl:top-[calc(68px+var(--alerts,0px))] xl:z-10 xl:max-h-[calc(100dvh-84px-var(--alerts,0px))] xl:rounded-lg xl:border xl:border-line'}>
      {bare ? null : (
      <div className="flex items-start gap-3 border-b border-line p-3">
        {nobody ? <span className="grid h-[46px] w-[46px] shrink-0 place-items-center rounded-full bg-teal-50 text-brand" aria-hidden><ClipboardList className="h-5 w-5" /></span> : <Face name={name || '?'} size="lg" />}
        <div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words={nobody ? undefined : ''}>{nobody ? <WorkTitle title={d?.task?.title ?? row?.title ?? row?.type ?? ''} /> : name || row?.type}</h2>
          <p className="text-xs text-slate-600" data-keep-words>{[sexAge(pe?.age ?? row?.age, pe?.sex ?? row?.sex), pe?.h1 ?? row?.h1, place(d?.row?.centre ?? row?.centre)].filter(Boolean).join(', ')}</p>
          <p className="mt-0.5 flex flex-wrap gap-x-2 text-xs text-slate-600">{pe?.died_on ? <span className="font-semibold text-slate-900"><span>Died on</span> <span data-keep-words>{dayMonth(pe.died_on)}</span></span> : null}{(pe?.lang ?? row?.lang) ? <span>{LANG[(pe?.lang ?? row?.lang) as string]}</span> : null}{pe?.area || pe?.city ? <span data-keep-words>{[pe.area, pe.city].filter(Boolean).join(', ')}</span> : null}</p></div>
        <button type="button" onClick={onClose} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 xl:h-7 xl:w-7"><X className="h-4 w-4" aria-hidden /></button>
      </div>)}
      {gone ? <div className="p-4 text-head text-slate-700"><p>{gone}</p><button type="button" onClick={() => onSaved()} className={cx(btn(), 'mt-3')}>Load the list again</button></div> : (
        <>
          {bare || (nobody && !act?.href) ? null : (
          <div className="flex gap-2 border-b border-line p-3">
            {phone ? <a href={`tel:${phone}`} className={cx(btn('main', 'md'), 'flex-1')}><Phone className="h-4 w-4" aria-hidden /><span className="tabular-nums" data-keep-words>{phoneText(phone)}</span></a> : act?.href ? <Link href={act.href} className={cx(btn('main', 'md'), 'flex-1')}><span>{act.verb}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : <span className={cx(btn('plain', 'md'), 'flex-1 text-slate-500')} data-keep-words>{pe ? pe.masked ?? <span data-words>No number</span> : ' '}</span>}
            {phone ? <a href={wa(phone)} target="_blank" rel="noreferrer" className={cx(btn('plain', 'md'), 'px-2.5')} aria-label="WhatsApp"><MessageCircle className="h-4 w-4" aria-hidden /></a> : null}
            {pe ?? row?.pid ? <Link href={`/people/${pe?.id ?? row?.pid}`} className={cx(btn('plain', 'md'), 'px-2.5')}><UserRound className="h-4 w-4" aria-hidden /><span>Chart</span></Link> : null}
          </div>)}
          {pe?.here && !IN_HOUSE.has(d?.row?.kind ?? '') && !all ? <HereBar h={pe.here} talk={Boolean(call) || d?.task?.code === 'CASE_ESTIMATE'} /> : null}
          {d?.calls?.length ? <Wanted calls={d.calls} className="border-b border-teal-200" /> : null}
          {!room && !alone && !nobody && (d?.row || row) ? <div className="border-b border-line px-3 py-2.5">
            <p className="text-head font-semibold leading-snug">{d?.home || row?.id.startsWith('home:') ? <><span>Going home</span>{d?.row?.what ?? row?.what ? <>: <span>{plain(d?.row?.what ?? row?.what)}</span></> : null}</> : <span>{plain(d?.row?.what ?? row?.what ?? row?.type)}</span>}</p>
            <p className="text-xs text-slate-600" data-keep-words>{[plain(d?.row?.doctor ?? row?.doctor), d?.row?.value ? formatRupeesShort(d.row.value) : null, d?.row?.payer === d?.row?.what ? null : d?.row?.payer ?? PAYER[d?.row?.payer_type ?? row?.payer_type ?? '']].filter(Boolean).join(', ')}</p>
            {over ? null : <div className="mt-1.5"><MiniLine at={placeOnLine(d?.row?.stop ?? row?.stop ?? '')} of={10} tone={due?.tone === 'late' ? 'bad' : due?.tone === 'soon' ? 'warn' : 'none'} label={stageLabel(d?.row?.stop ?? row?.stop ?? '', d?.row?.stage ?? row?.stage ?? '')} />{d?.row?.state && !d.home && !d.coming && !call?.lead?.wants_on && !/^call/i.test(d.row.state) && d.row.state !== stageLabel(d.row.stop, d.row.stage) ? <p className="mt-0.5 truncate text-xs text-slate-600"><StateLine state={d.row.state} on={d.row.state_on} /></p> : null}</div>}
          </div> : null}
          {rest ? <div role="status" className="flex flex-wrap items-center gap-2 border-b border-line bg-teal-50 px-3 py-2 text-grid font-semibold text-teal-900"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span className="min-w-0 flex-1">{over && !all ? 'This step is finished' : 'Your desk has nothing more to do for this patient'}</span>{row && !bare ? <button type="button" onClick={onSkip} className={btn('main')}><span>Next patient</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></button> : null}</div> : null}
          {reasons.length > 0 && !over && !bare ? (
            <div className="border-b border-ai-200 bg-ai-50 p-3">
              <p className="flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>Why this patient needs us</span><span className="ml-auto"><Risk v={d?.row?.risk ?? row?.risk ?? 0} wide /></span></p>
              <ul className="mt-1.5 space-y-1 text-grid leading-snug text-slate-800">{reasons.slice(0, 4).map((r) => <li key={r.text} className="flex gap-1.5"><span className="mt-[7px] h-1 w-1 shrink-0 rounded-full bg-ai-600" aria-hidden /><span className="min-w-0 flex-1">{singular(r.text)}</span></li>)}</ul>
              {advice.length > 0 ? <div className="mt-2 border-t border-ai-200 pt-2 text-grid leading-snug"><p className="font-semibold">Do this now</p>{advice.map((a) => <p key={a} className="mt-0.5">{a}</p>)}</div> : null}
              {steps.length > 0 ? <div className="mt-2.5 space-y-2">{steps.map((s) => <PreparedStep key={s.id} s={s} person={pe?.id ?? row?.pid} phone={phone} onDone={() => saved()} />)}</div> : null}
            </div>) : null}
          {!d ? <div className="space-y-2 p-3" aria-busy="true">{[70, 90, 55].map((w) => <div key={w} className="h-4 animate-pulse rounded bg-slate-100" style={{ width: `${w}%` }} />)}</div> : (
            <div className={cx(wait && had.current && 'pointer-events-none opacity-50')} aria-busy={wait}>
              {call && !all ? <CallBox key={call.task.id} card={call} run={run} known={alone} onSaved={save} onSkip={onSkip} /> : d.task && boxed ? (d.home ? null : <p className="px-3 pt-2.5 text-xs text-slate-600"><TaskWho t={d.task} due={due} /></p>) : d.task && !over && !paper ? (
                <div className="border-b border-line p-3">{nobody ? <p className="text-grid font-semibold">{d.task.type}</p> : <><p className="text-grid font-semibold">Next step</p><p className="text-grid"><WorkTitle title={d.task.title} /></p></>}
                  <p className="text-xs text-slate-600"><TaskWho t={d.task} due={due} /></p>
                  {d.task.by ? <p className="text-xs text-slate-600"><span>Given by</span> <span data-keep-words>{plain(d.task.by)}</span></p> : null}
                  {watchAt(d.task.about) ? <Link href={watchAt(d.task.about) as string} className={cx(btn('plain', 'md'), 'mt-2 w-full')}><span>{/^(downloads|SOURCE_)/.test(d.task.about as string) ? 'Open the list' : 'Open these patients'}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}
                  {act && d.task.mine ? <div className="mt-2">{act.href && room && act.href.startsWith(`/cases/${room.id}`) ? <button type="button" onClick={() => room.go(act.href as string)} className={cx(btn('main', 'md'), 'w-full')}><span>{act.verb}</span><ArrowRight className="h-4 w-4" aria-hidden /></button> : act.href ? (phone || bare ? <Link href={act.href} className={cx(btn('main', 'md'), 'w-full')}><span>{act.verb}</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null) : <TickHere task={d.task.id} how={act.tick ?? 'done'} subject={d.task.subject_id} verb={act.verb} onSaved={save} />}</div> : null}
                </div>) : null}
              {naming && pe && !over ? <WhoIsIt key={pe.id} person={pe} onDone={save} /> : null}
              {paper ? desk : null}
              {all ? null : <StepBox key={`${d.row?.kind}:${d.row?.sid}:${d.row?.stage}`} m={d} papers={mine.some((m) => m.paper)} room={Boolean(room)} alone={alone} asked={Boolean(d.card) && /^(DAYCARE|HC)_CONFIRM$/.test(d.task?.code ?? '')} onDone={save} />}
              {pe && (pe.age === null || pe.sex === null) && (d.visit?.can || (d.appointment?.can && d.appointment.today)) && !over ? <Basics key={`${pe.id}${pe.age}${pe.sex}`} person={pe} onDone={() => saved()} /> : null}
              {paper ? null : desk}
              {!call && !d.task && !over && !hasStep(d) && d.row && kindHref(d.row.kind, d.row.sid) ? <div className="border-b border-line p-3 last:border-0"><p className="mb-2 text-grid text-slate-600">Nothing is due yet. The desk gets it on its day.</p><Link href={kindHref(d.row.kind, d.row.sid) as string} className={cx(btn('plain', 'md'), 'w-full')}><span>Open</span><ArrowRight className="h-4 w-4" aria-hidden /></Link></div> : null}
              {d.ticks && !bare ? <div className="border-b border-line p-3"><p className="text-grid font-semibold"><span>Ready for the operation</span>, <span data-keep-words>{TICKS.filter(([k]) => d.ticks?.[k] === 'done' || d.ticks?.[k] === 'na').length}/{TICKS.length}</span></p>
                <ul className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1 text-grid">{TICKS.map(([k, l]) => { const s = d.ticks?.[k] ?? 'open'; return <li key={k} className="flex min-w-0 items-center gap-1.5"><span className={cx('grid h-4 w-4 shrink-0 place-items-center rounded-full border', s === 'done' ? 'border-brand bg-brand text-white' : s === 'na' ? 'border-slate-300 bg-slate-200' : s === 'doing' ? 'border-amber-500 bg-amber-100' : s === 'stop' ? 'border-red-600 bg-red-100' : 'border-slate-300')} aria-hidden>{s === 'done' ? <Check className="h-3 w-3" strokeWidth={3} /> : null}</span><span className="truncate">{l}</span><span className="truncate text-xs text-slate-500">{TICK_WORD[s]}</span></li>; })}</ul></div> : null}
              {d.others.length > 0 && !all && (!bare || over) ? <div className="border-b border-line p-3"><p className="text-grid font-semibold">{over ? 'What happens next' : 'Also open for this patient'}</p><AlsoOpen rows={d.others.slice(0, 5)} person={pe?.id} /></div> : null}
              {d.log.length > 0 && !bare ? <div className="p-3"><p className="text-grid font-semibold">What happened before</p><ul className="mt-1.5 space-y-1.5 text-xs text-slate-700">{d.log.map((l, i) => { const Icon = lookOf(l.kind).icon; return <li key={`${l.at}${l.kind}${i}`} className="flex gap-2"><span className="w-[58px] shrink-0 whitespace-nowrap text-slate-500" data-keep-words>{daysFrom(l.at) === 0 ? clock(l.at) : dayMonth(l.at)}</span><Icon className={cx('mt-0.5 h-3 w-3 shrink-0', l.tone === 'bad' ? 'text-red-700' : 'text-slate-500')} aria-hidden /><span className="min-w-0"><LogText l={l} />{l.by ? <span className="text-slate-500" data-keep-words> {plain(l.by)}</span> : null}</span></li>; })}</ul></div> : null}
            </div>)}
        </>)}
    </aside>
  );
}
/** Which desk or person has the step, and until when. */
function TaskWho({ t, due }: { t: NonNullable<SideData['task']>; due: ReturnType<typeof dueOf> }) {
  return <><span>{t.desk}</span>{t.staff ? <span data-keep-words>, {plain(t.staff)}</span> : null}{due ? <span className={cx(due.tone === 'late' ? 'font-semibold text-red-700' : '')}>, {due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></>}</span> : null}</>;
}

/** The call without leaving the list: what to say, what the patient said, and only the fields that answer needs. */
export function CallBox({ card, run, known, onSaved, onSkip }: { card: Card; run: boolean; /** On the page of this very thing, which already says why we call. */ known?: boolean; onSaved: () => void; onSkip: () => void }) {
  const [picked, setPicked] = useState<Answer | null>(null); const [state, action] = useFormState<DoState, FormData>(saveCallHere, {}); const done = useRef(onSaved); done.current = onSaved;
  // After "No answer" the same call is still open: the answers come back for the next try.
  useEffect(() => { if (state.ok) { setPicked(null); done.current(); } }, [state.ok]);
  const answers = answersFor(card); const has = (f: string) => picked?.fields?.includes(f as never) ?? false; const f = card.followup; const t = card.task;
  const doctor = card.appointment?.consultant_id ?? f?.consultant_id ?? card.case?.consultant_id ?? card.tests?.find((x) => x.consultant_id)?.consultant_id ?? card.opinion?.consultant_id ?? null; const big = 'flex min-h-11 w-full items-center gap-2 rounded-md border border-slate-300 bg-white px-3 text-left text-head font-semibold hover:border-brand hover:bg-teal-50 xl:min-h-9 xl:text-grid';
  return (
    <div className="border-b border-line p-3">
      <div className="flex items-center gap-2"><p className="text-grid font-semibold">{t.type_name}</p>{t.attempts ? <Chip tone="warn"><span data-keep-words>{t.attempts}</span> <span>tried</span></Chip> : null}{run ? <button type="button" onClick={onSkip} className={cx(btn('quiet'), 'ml-auto h-7 px-1.5 text-xs')}><SkipForward className="h-3.5 w-3.5" aria-hidden /><span>Skip</span></button> : null}</div>
      {known && card.feedback ? null : <CallFacts card={card} />}
      {card.script ? <details className="mt-2 rounded-md border border-line bg-slate-50 px-2.5"><summary className="flex min-h-9 cursor-pointer items-center text-grid font-medium text-teal-800">What to say</summary><div className="pb-2.5 text-grid" data-keep-words><KbBody body={scriptOf(card)} small /></div></details> : null}
      {!picked ? (
        <div className="mt-2.5"><p className="text-xs font-medium text-slate-600">What did the patient say?</p>
          <div className="mt-1 grid gap-1.5">{answers.map((a) => (a.href ? <Link key={a.key} href={a.href} className={big}><span className="flex-1">{a.label}</span><ArrowRight className="h-4 w-4 text-slate-400" aria-hidden /></Link> : <button key={a.key} type="button" onClick={() => setPicked(a)} className={big}>{a.label}</button>))}{answers.some((a) => a.key === EMERGENCY.key) || !card.person ? null : <button type="button" onClick={() => setPicked(EMERGENCY)} className={cx(big, '!border-red-300 text-red-800 hover:!bg-red-50')}><Siren className="h-4 w-4 shrink-0" aria-hidden /><span>{EMERGENCY.label}</span></button>}</div>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">{[NO_ANSWER, AGAIN].map((a) => <button key={a.key} type="button" onClick={() => setPicked(a)} className={cx(big, 'justify-center font-medium text-slate-700')}>{a.label}</button>)}</div>{card.person ? <DiedLine person={card.person.id} onDone={onSaved} className="mt-1.5" /> : null}</div>
      ) : (
        <form action={action} className="mt-2.5 space-y-3">
          <input type="hidden" hidden name="task_id" value={t.id} /><input type="hidden" hidden name="answer" value={picked.key} />
          <div className="flex items-center justify-between gap-2 rounded-md border border-brand bg-teal-50 pl-3 pr-1"><span className="py-2 text-head font-semibold text-teal-900">{picked.label}</span><button type="button" onClick={() => setPicked(null)} className={cx(btn('quiet'), 'h-7')}>Change</button></div>
          {has('tests') ? <fieldset><input type="hidden" hidden name="needs_tests" value="yes" /><legend className="text-grid font-semibold">Which tests?</legend>{card.tests?.map((x) => <label key={x.id} className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name="tests" value={x.id} defaultChecked className="h-4 w-4 accent-teal-700" /><span data-keep-words>{x.name}</span></label>)}</fieldset> : null}
          {has('slot') ? <SlotPicker centre={t.centre_id} doctors={card.doctors ?? []} doctor={doctor} speciality={card.lead?.speciality ?? f?.speciality_id ?? card.opinion?.speciality_id ?? null} from={card.lead?.wants_on ?? (t.code === 'VISIT_BOOK' || t.code === 'FOLLOWUP' ? f?.due_on ?? null : null)} /> : null}
          {has('on') && picked.day ? <DayPick label={picked.day.label} from={picked.day.from} /> : null}{has('at') ? <WhenPick /> : null}{has('reason') ? <ReasonPick reasons={card.reasons} /> : null}
          {has('report') ? <label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name="have_report" value="yes" className="h-4 w-4 accent-teal-700" /><span>We have the report already</span></label> : null}
          {has('grievance') ? <RegisterFields codes={card.feedback?.codes ?? []} /> : null}
          {has('coming') ? <ComingFields what centre={t.centre_id} /> : <Note label={picked.note} />}<Problem error={state.error} /><Save wide>{run ? 'Save, next patient' : 'Save'}</Save><p className="text-xs text-slate-600">{picked.after}</p>
        </form>)}
    </div>
  );
}

/** What the insurer decided, and for desks that may see amounts, what is left for the patient. */
export function InsurerSaid({ q }: { q: NonNullable<Card['insurance']> }) {
  const gap = q.asked && q.given ? q.asked - q.given : 0; const word = q.status === 'approved' ? 'Approved' : q.status === 'partly_approved' ? 'Approved a part' : q.status === 'refused' ? 'Said no' : 'Has answered';
  return <><span data-keep-words>{q.payer}</span>: <span>{word}</span>{q.given ? <>, {gap > 0 ? <Of a={formatRupees(q.given)} b={formatRupees(q.asked as number)} className="font-semibold" /> : <b className="font-semibold" data-keep-words>{formatRupees(q.given)}</b>}</> : null}{gap > 0 ? <>. <span>The patient pays</span> <b className="font-semibold" data-keep-words>{formatRupees(gap)}</b></> : null}</>;
}

/** What our doctor advises, to be read out to the patient as it stands. */
export function OpinionSaid({ o }: { o: NonNullable<Card['opinion']> }) {
  return (<span className="block">{o.told_at ? <span className="block text-slate-600"><span>Told</span> <Day on={o.told_at} />{o.said ? <span data-keep-words>: {o.said}</span> : null}</span> : null}
    <span className="block"><b className="font-semibold">{OPINION_ADVICE[o.advice ?? ''] ?? 'Opinion'}</b>, <span data-keep-words>{plain(o.doctor)}</span></span>{o.text ? <span className="mt-1 block whitespace-pre-line rounded-md bg-slate-50 px-2.5 py-2" data-keep-words>{o.text}</span> : null}</span>);
}

/** What an unhappy patient gave us, in their words, and what the stay itself shows. */
export function UnhappyFacts({ f }: { f: NonNullable<Card['feedback']> }) {
  return (<span className="block"><span className="block"><Of a={f.score} b={10} className="font-semibold text-red-700" />{f.tags.length > 0 ? <>, {f.tags.map((x, i) => <span key={x}>{i > 0 ? ', ' : null}<span>{x}</span></span>)}</> : null}<span className="text-slate-600">, <Day on={f.at} />{f.doctor ? <span data-keep-words>, {plain(f.doctor)}</span> : null}</span></span>
    {f.comment ? <span className="mt-1 block break-words rounded-md bg-slate-50 px-2.5 py-2" data-keep-words>“{f.comment}”</span> : null}</span>);
}

/** Why we call, in one or two lines. */
function CallFacts({ card }: { card: Card }) {
  const { lead: l, appointment: a, followup: f, case: c, insurance: q, tests, opinion: so, emergency: em, feedback: fb, task: t } = card; const out: React.ReactNode[] = [];
  if (l && t.subject_type === 'lead') out.push(<><span data-keep-words>{l.concern ? `“${l.concern}”` : null}</span> {l.campaign || l.source ? <span className="text-slate-600"><span>From</span> {l.campaign ? <span data-keep-words>{l.campaign}</span> : <span>{l.source}</span>}, <span data-keep-words>{dayWord(l.since)}</span></span> : null}</>);
  if (l?.wants_on) out.push(<b className="font-semibold text-teal-900"><Wish on={l.wants_on} part={l.wants_part} /></b>);
  if (a) out.push(<span data-keep-words><b className="font-semibold">{dayWord(a.at)}, {clock(a.at)}</b> {plain(a.doctor)}</span>);
  if (f) out.push(<><span>{f.title}</span>, <span>{dayWord(f.due_on)}</span>{f.note ? <span data-keep-words>. {f.note}</span> : null}</>);
  if (f?.home) out.push(<span className="text-slate-600"><span>Went home</span> <Day on={f.home.on} />{f.home.op_on ? <>, <span>operation</span> <Day on={f.home.op_on} /></> : null}</span>);
  if (c) out.push(<>{c.planned_on ? <><span>Admission</span> <span data-keep-words>{dayWord(c.planned_on)}</span>. </> : null}<span className={c.estimate_shared ? 'text-slate-600' : 'font-medium text-amber-800'}>{c.estimate_shared ? 'The cost has been explained' : 'The cost has not been explained yet'}</span></>);
  if (em) out.push(<><b className="font-semibold" data-keep-words>{em.what}</b>. <span>Expected</span> <span data-keep-words>{dayWord(em.at)}, {clock(em.at)}</span>{em.note ? <span data-keep-words>. {em.note}</span> : null}</>);
  if (q) out.push(<InsurerSaid q={q} />); if (so) out.push(<OpinionSaid o={so} />);
  if (fb) out.push(<UnhappyFacts f={fb} />);
  if (tests?.length) out.push(<span data-keep-words>{tests.map((x) => x.name).join(', ')}</span>);
  return out.length > 0 ? <div className="mt-1 space-y-0.5 text-grid leading-snug">{out.map((x, i) => <p key={i}>{x}</p>)}{fb && fb.troubles.length > 0 ? <div className="!mt-2 rounded-md border border-ai-200 bg-ai-50 p-2.5"><p className="mb-1.5 flex items-center gap-1.5 text-grid font-semibold text-ai-800"><BrainCircuit className="h-4 w-4" aria-hidden /><span>What the stay shows</span></p><Troubles rows={fb.troubles} most={4} /></div> : null}</div> : null;
}

function TickHere({ task, how, subject, verb, onSaved }: { task: string; how: string; subject: string | null; verb: string; onSaved: () => void }) {
  const [state, action] = useFormState<DoState, FormData>(tickHere, {}); const done = useRef(onSaved); done.current = onSaved;
  useEffect(() => { if (state.ok) done.current(); }, [state.ok]);
  return <form action={action}><input type="hidden" hidden name="task_id" value={task} /><input type="hidden" hidden name="how" value={how} />{subject ? <input type="hidden" hidden name="subject_id" value={subject} /> : null}<Save wide>{verb}</Save><Problem error={state.error} /></form>;
}

/** Copies a drafted message, for the time WhatsApp is not connected yet. */
export function CopyButton({ text }: { text: string }) {
  const [ok, setOk] = useState(false); const copy = useCallback(() => { void navigator.clipboard.writeText(text).then(() => { setOk(true); setTimeout(() => setOk(false), 2000); }); }, [text]);
  return <button type="button" onClick={copy} className={cx(btn('quiet'), 'h-7 text-xs')}><Copy className="h-3.5 w-3.5" aria-hidden /><span>{ok ? 'Copied' : 'Copy'}</span></button>;
}

/** "today", "yesterday" are words to translate; "26 Dec" stays as it is. */
function Day({ on }: { on: string }) { const d = dayWord(on); return /^(today|tomorrow|yesterday)$/.test(d) ? <span>{d}</span> : <span data-keep-words>{d}</span>; }

