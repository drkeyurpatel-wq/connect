'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowRight, Check, HeartHandshake, Minus, MoveRight } from 'lucide-react';
import Link from '@/components/shared/Link';
import { orderStep, placeOrder } from '@/app/(staff)/diagnostics/actions';
import { markFit, patientLeft, planDischarge, setStep } from '@/app/(staff)/discharge/actions';
import { askOpinion, closeComplaint, closeOpinion, closeRequest, openComplaint, raiseRequest, recordRound, setFlag, setPlan, stayLists, type StayLists } from '@/app/(staff)/inpatients/actions';
import { DayPick } from '@/components/line/pick';
import { DISCHARGE_TYPE } from '@/lib/discharge';
import { clock, dayMonth, dayWord, dueOf } from '@/lib/due';
import { formatRupees } from '@/lib/format';
import { KIND, STATUS } from '@/lib/insurance';
import { PAYER, plain } from '@/lib/line';
import { ABOUT, DIED, firstPart, IN_PART, isOver, leftWord, partOf, ROUND, stayLine, stayParts, type HomeStepRow, type StayPart, type StayRoomData, type StayTest } from '@/lib/stay-room';
import { shortTitle } from '@/lib/task-title';
import { AskInsurer, InsuranceStep } from './InsuranceStep';
import { useLive, useNow } from './live';
import { DayWords, NothingHere, PartHead, RoomBack, RoomFacts, RoomHead, RoomPart, showPart, Stat, StepHere, WhyBox } from './Room';
import { Side } from './Side';
import { StayFamily } from './StayFamily';
import { Act, Do, Field, field, Go, Pick } from './step-parts';
import { Timeline } from './Timeline';
import { btn, Chip, cx, Panel, PanelHead } from './ui';

/** Which other screens this reader may open from here. */
export type StayMay = { chart: boolean; case: boolean; ot: boolean; bed: boolean; tests: boolean; request: boolean; care: boolean; links: boolean };
const LABEL: Partial<Record<StayPart, string>> = { insurance: 'Open the request', opinions: 'Read the question', needs: 'Open the requests', family: 'Tell the family', home: 'Open the steps' };
const area = cx(field, 'h-auto py-2 xl:h-auto');

/**
 * One stay on one screen, for every desk that looks after the patient: today's plan, the operation, tests, the insurer, what the patient asked for,
 * the family, and each step of going home with the desk that has it. Everything is done in place.
 */
export function StayRoom({ first, at, may, start, back }: { back: { href: string; label: string }; first: StayRoomData; /** When it was read. */ at: string; may: StayMay; start: StayPart | null }) {
  const { data: r, load, stale } = useLive<StayRoomData>(`/api/board?what=stay&id=${first.stay.id}`, first); const now = useNow(at, 30); const s = r.stay; const over = isOver(r);
  const parts = useMemo(() => stayParts(r, now), [r, now]); const [open, setOpen] = useState<string | null>(() => start ?? (isOver(first) ? null : firstPart(stayParts(first, Date.parse(at)), Date.parse(at))));
  const [step, setStep_] = useState<string | null>(null); const [rev, setRev] = useState(0);
  const saved = useCallback(async () => { await load(); setStep_(null); setRev((n) => n + 1); window.dispatchEvent(new Event('h1:changed')); }, [load]); const done = () => void saved();
  const show = useCallback((key: string) => { setOpen(key); showPart(key); }, []); const go = useCallback((href: string) => { window.location.assign(href); }, []);
  const openStep = (id: string) => { setStep_(id); if (window.innerWidth < 1280) requestAnimationFrame(() => document.getElementById('step')?.scrollIntoView({ behavior: 'smooth', block: 'start' })); };
  const own = r.step && r.step.own ? r.step : null; const mine = own ? r.tasks.find((t) => t.task_id === own.id) ?? null : null; const at_ = mine ? partOf(mine.code) : null; const here = !step && mine && at_ && IN_PART.has(mine.code) ? at_ : null;
  const panel = step ?? (own && !here ? `task:${own.id}` : s.status === 'arrived' && r.can.admit ? `stay:${s.id}` : null);
  const next = parts.filter((l) => l.desk && l.due && l.state !== 'later').sort((a, b) => (a.due as string).localeCompare(b.due as string))[0] ?? parts.find((l) => l.desk && ['open', 'stop', 'doing'].includes(l.state));
  const waits = r.tasks.filter((t) => partOf(t.code) !== 'home' && t.task_id !== own?.id); const goes = s.goes_on ?? r.home?.planned_on ?? null; const late = parts.find((l) => l.key === 'home')?.state === 'stop'; const died = r.home?.type === DIED && r.home.status !== 'planned';
  return (
    <div>
      <RoomBack {...back} stale={stale} />
      <RoomHead who={{ id: s.person_id, name: s.name, h1: s.h1, age: s.age, sex: s.sex, language: s.language, mobile: s.mobile, practice: s.practice }} chart={may.chart} line={stayLine(r)} lineLabel="The way of this stay"
        what={s.what ? <span data-keep-words>{s.what}</span> : <span className="text-slate-600">What for is not written</span>} under={[plain(s.doctor), s.speciality, s.area, s.city]}
        chips={<>{s.died_on ? <Chip><span>Died on</span> <span data-keep-words>{dayMonth(s.died_on)}</span></Chip> : r.home && ['against_advice', 'referred_out'].includes(r.home.type) && r.home.status !== 'planned' ? <Chip tone="warn"><span>{r.home.type === 'referred_out' ? 'To another hospital' : 'Against the doctor\u2019s advice'}</span></Chip> : null}{s.kind === 'emergency' ? <Chip tone="bad"><span>Emergency</span></Chip> : null}{r.row?.nobody && !over ? <Chip tone="bad"><span>No desk has this</span></Chip> : null}</>}
        stats={<>
          <Stat label={over ? 'Was in' : 'Bed'} value={s.bed ? <span data-keep-words>{s.bed}</span> : <span className={over ? 'text-slate-500' : 'text-red-700'}>No bed yet</span>} sub={s.ward ? <span data-keep-words>{s.ward}</span> : null} />
          <Stat label={over ? 'Days in hospital' : 'Day'} value={<span data-keep-words>{s.day}</span>} sub={s.days ? <><span>planned</span> <span data-keep-words>{s.days}</span></> : null} />
          <Stat label={over ? (r.home?.type === DIED ? 'Left the hospital' : leftWord(r.home?.type)) : 'Goes home'} value={over ? <span data-keep-words>{dayMonth(r.home?.left_at ?? s.left_at ?? at)}</span> : died ? <span className="text-slate-500" aria-hidden>&ndash;</span> : goes ? <DayWords day={goes} /> : <span className="text-amber-800">No day yet</span>} sub={over || died || !late ? null : <span className="font-semibold text-red-700">{r.home?.status === 'in_progress' ? 'takes too long' : goes ? 'the day has passed' : 'plan it'}</span>} />
          <Stat label="Who pays" value={<span>{s.payer_type ? PAYER[s.payer_type] ?? s.payer_type : 'Not known yet'}</span>} sub={s.payer && s.payer_type !== 'cash' ? <span className="block max-w-[11rem] truncate" data-keep-words>{s.payer}</span> : null} />
        </>} />
      {r.flags.length > 0 ? <ul className="mt-3 space-y-1.5">{r.flags.map((f) => (
        <li key={f.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-head text-red-900"><span className="min-w-0 flex-1"><b className="font-semibold">{f.name}</b>{f.note ? <span data-keep-words>: {f.note}</span> : null}</span>
          {r.can.flag && !over ? <Act action={setFlag} fields={{ admission_id: s.id, flag_code: f.code, raise: 'no' }} onDone={done}><Go kind="plain" wide={false} small>Remove</Go></Act> : null}</li>))}</ul> : null}

      <div className="mt-3 grid items-start gap-3 xl:grid-cols-[minmax(0,1fr)_348px] xl:grid-rows-[auto_1fr]">
        <div id="step" className="scroll-mt-20 xl:col-start-2 xl:row-start-1">
          {here && mine ? <StepHere t={mine} now={now} label={LABEL[here] ?? 'Open it'} onGo={() => show(here)}>{mine.code === 'WARD_ACCEPT' ? <Do what="received" id={s.id} onDone={done}><Go>Received in the ward</Go></Do> : undefined}</StepHere>
            : panel ? <Side key={panel} id={panel} rev={rev} row={null} run={false} bare room={{ id: s.id, go }} onClose={() => setStep_(null)} onSaved={done} onSkip={() => setStep_(null)} onOpen={openStep} />
            : over ? <Panel className="px-3 py-2.5 text-grid"><p className="flex items-center gap-2 font-semibold"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span>The stay is over</span></p>{waits.length > 0 ? <p className="mt-1 text-slate-600"><span data-keep-words>{waits.length}</span> <span>{waits.length === 1 ? 'thing is still open, see below' : 'things are still open, see below'}</span></p> : null}</Panel>
            : <NothingHere mine={parts.some((l) => l.mine) ? 'Your desk has work here' : null} next={next} now={now} />}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-1 xl:row-span-2 xl:row-start-1">
          <Panel>
            <PanelHead title={over ? 'What was done' : 'This stay'} note={over ? null : <span>Every desk, now</span>} />
            <PartHead what="How it stands" count="Done" />
            <ul className="divide-y divide-line">{parts.filter((l) => l.state !== 'na').map((l) => <RoomPart key={l.key} l={l} now={now} on={open === l.key} onToggle={() => setOpen(open === l.key ? null : l.key)}><Body part={l.key as StayPart} r={r} now={now} may={may} over={over} onDone={done} onOpen={openStep} /></RoomPart>)}</ul>
            {parts.some((l) => l.state === 'na') ? <p className="border-t border-line px-3 py-2 text-grid text-slate-600 lg:pl-11"><span>Not needed for this patient</span>: {parts.filter((l) => l.state === 'na').map((l, i) => <span key={l.key}>{i > 0 ? ', ' : ''}<span>{l.label}</span></span>)}</p> : null}
          </Panel>
          {r.log.length > 0 ? <Panel><PanelHead title="What happened" note={<span>All desks, since the patient came in</span>} /><Timeline log={r.log} all={may.chart ? `/people/${s.person_id}?tab=history` : undefined} /></Panel> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-2 xl:row-start-2">
          {r.row?.open && !over && (r.row.reasons.length > 0 || r.ai.length > 0) ? <WhyBox risk={r.row.risk} reasons={r.row.reasons} steps={r.ai} person={s.person_id} phone={s.mobile} onDone={done} /> : null}
          {waits.length > 0 ? <Panel><PanelHead title={over ? 'Still open' : 'Waiting for this patient'} note={<span data-keep-words>{waits.length}</span>} /><ul className="divide-y divide-line">{waits.slice(0, 8).map((t) => { const p = partOf(t.code); const due = dueOf(t.due_at, null, now); const row = <><span className="min-w-0 flex-1"><span className="block text-grid font-medium leading-snug">{shortTitle(plain(t.name))}</span><span className="block truncate text-xs text-slate-600"><span>{t.desk}</span>{t.staff ? <span data-keep-words>, {plain(t.staff)}</span> : null}</span></span>{due ? <span className={cx('shrink-0 text-xs', due.tone === 'late' ? 'font-semibold text-red-700' : due.tone === 'soon' ? 'font-medium text-amber-800' : 'text-slate-600')}>{due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></>}</span> : null}</>;
            return <li key={t.task_id}>{p ? <button type="button" onClick={() => show(p)} className="flex w-full items-start gap-3 px-3 py-2 text-left hover:bg-slate-50">{row}</button> : <span className="flex items-start gap-3 px-3 py-2">{row}</span>}</li>; })}</ul></Panel> : null}
          <Panel><PanelHead title="Who looks after the patient" />
            <RoomFacts rows={[['Doctor', <span key="d" data-keep-words>{plain(s.doctor)}</span>, s.doctor], ['Counsellor', <span key="c" data-keep-words>{plain(s.counsellor)}</span>, s.counsellor], ['Room', s.room], ['Came in', <span key="a" data-keep-words>{s.arrived_at ? `${dayMonth(s.arrived_at)}, ${clock(s.arrived_at)}` : ''}</span>, s.arrived_at], ['Family gets the news', <span key="f" data-keep-words>{r.family.people.map((p) => p.name).join(', ')}</span>, r.family.people.length > 0 ? 'x' : null], ['Care at home', r.care ? <span key="h">{r.care.start_on ? <><span>from</span> <span data-keep-words>{dayMonth(r.care.start_on)}</span></> : 'Asked for'}</span> : null]]} />
            <div className="flex flex-wrap gap-1 border-t border-line p-2">{s.case_id && may.case ? <Link href={`/cases/${s.case_id}`} className={btn('quiet')}>Page of the operation</Link> : null}{may.links && !over && !died ? <Link href={`/inpatients/${s.id}/links`} className={btn('quiet')}>QR code for the bedside</Link> : null}{may.care && !r.care && !died ? <Link href={`/home-care/new?person=${s.person_id}&stay=${s.id}`} className={btn('quiet')}><HeartHandshake className="h-4 w-4" aria-hidden /><span>Arrange care at home</span></Link> : null}</div></Panel>
        </div>
      </div>
    </div>
  );
}

type Shared = { r: StayRoomData; now: number; may: StayMay; over: boolean; onDone: () => void; onOpen: (id: string) => void };
function Body({ part, ...x }: Shared & { part: StayPart }) {
  const { r } = x;
  if (part === 'bed') return <Bed {...x} />; if (part === 'plan') return <Plan {...x} />; if (part === 'op') return <Op {...x} />; if (part === 'tests') return <Tests {...x} />; if (part === 'opinions') return <Opinions {...x} />;
  if (part === 'insurance') return <Insurer {...x} />; if (part === 'needs') return <Needs {...x} />; if (part === 'round') return <Round {...x} />; if (part === 'family') return <StayFamily r={r} over={x.over} onDone={x.onDone} />; return <Home {...x} />;
}
/** The lists of a form, read when it opens. */
export function useStayLists(centre: string, on: boolean) {
  const [d, setD] = useState<StayLists | null>(null); useEffect(() => { let live = true; if (on && !d) void stayLists(centre).then((x) => { if (live) setD(x); }); return () => { live = false; }; }, [centre, on, d]);
  return d;
}
const Wait = () => <div className="h-20 animate-pulse rounded-md bg-slate-100" aria-busy="true" />;
/** Several things can be written down in one part: the buttons stand in a row, the chosen form opens under them. */
export function Choices({ list, value, onPick }: { list: [string, string, boolean?][]; value: string; onPick: (v: string) => void }) {
  const show = list.filter(([, , on]) => on !== false); return show.length === 0 ? null : <div className="flex flex-wrap gap-1.5">{show.map(([k, l]) => <button key={k} type="button" aria-expanded={value === k} onClick={() => onPick(value === k ? '' : k)} className={cx(btn('plain', 'md'), 'max-lg:h-11', value === k && '!border-brand !bg-teal-50 !text-teal-900')}>{l}</button>)}</div>;
}
export const Sheet = ({ children }: { children: React.ReactNode }) => <div className="dense rounded-md bg-slate-50 p-3">{children}</div>;

function Bed({ r, may, over, onDone }: Shared) {
  const s = r.stay;
  if (s.status === 'arrived') return <p className="text-grid text-slate-600">{r.can.admit ? 'The free beds are in the box of the next step.' : 'The admission desk gives the bed.'}</p>;
  return (
    <div className="flex flex-wrap items-center gap-2"><dl className="flex flex-1 flex-wrap gap-x-8 gap-y-1.5 text-grid">{([['Ward', s.ward], ['Bed', s.bed], ['Room', s.room], ['In bed since', s.admitted_at ? `${dayMonth(s.admitted_at)}, ${clock(s.admitted_at)}` : null], ['Received', s.accepted_at ? `${dayMonth(s.accepted_at)}, ${clock(s.accepted_at)}` : null]] as [string, string | null][]).filter(([, v]) => v).map(([k, v]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className="font-medium" data-keep-words>{v}</dd></div>)}</dl>
      {!s.accepted_at && r.can.admit && !over ? <Do what="received" id={s.id} onDone={onDone}><Go wide={false}>Received in the ward</Go></Do> : null}
      {may.bed && s.bed_id && !over ? <Link href={`/beds/${s.bed_id}`} className={btn('plain')}><span>Move to another bed</span><MoveRight className="h-4 w-4" aria-hidden /></Link> : null}</div>
  );
}

function Plan({ r, onDone }: Shared) {
  const t = r.plan.today; const [open, setOpen] = useState(t ? '' : 'plan'); const lists = useStayLists(r.stay.centre_id, open === 'flag'); const [flag, setCode] = useState(''); const close = () => { setOpen(''); onDone(); };
  return (
    <div className="space-y-3">
      {t ? <p className="whitespace-pre-line break-words text-head" data-keep-words>{t.text}</p> : r.can.plan ? null : <p className="text-grid text-slate-600">The doctor or the ward writes the plan after the round.</p>}
      <Choices value={open} onPick={setOpen} list={[['plan', t ? 'Change the plan' : 'Write the plan', r.can.plan && Boolean(t)], ['flag', 'Something everyone should know', r.can.flag]]} />
      {open === 'plan' && r.can.plan ? <Act action={setPlan} fields={{ admission_id: r.stay.id }} onDone={close} className="dense space-y-3"><Field label="What will happen today?"><textarea name="plan" required minLength={2} maxLength={1000} rows={3} defaultValue={t?.text ?? ''} className={area} /></Field><DayPick name="expected_discharge_on" label="When will the patient go home?" value={r.stay.goes_on && Date.parse(r.stay.goes_on) >= Date.now() - 86_400_000 ? r.stay.goes_on : ''} /><Go wide={false}>Save the plan</Go></Act> : null}
      {open === 'flag' ? !lists ? <Wait /> : <Sheet><Act action={setFlag} fields={{ admission_id: r.stay.id, raise: 'yes' }} onDone={close} className="space-y-3"><Pick name="flag_code" label="What should everyone know?" options={lists.flags.filter(([k]) => !r.flags.some((f) => f.code === k))} value={flag} onPick={setCode} /><Field label="Note, if any"><input name="note" maxLength={300} autoComplete="off" className={field} /></Field><Go wide={false}>Show it on every list</Go></Act></Sheet> : null}
      {r.plan.before.length > 0 ? <div><p className="text-xs font-medium text-slate-600">Plans of the days before</p><ol className="mt-1 divide-y divide-line border-y border-line text-grid">{r.plan.before.map((p) => <li key={p.on} className="flex gap-3 py-1.5"><span className="w-20 shrink-0 text-slate-600"><DayWords day={p.on} /></span><span className="min-w-0 whitespace-pre-line break-words" data-keep-words>{p.text}</span></li>)}</ol></div> : null}
    </div>
  );
}

function Op({ r, may }: Shared) {
  const o = r.op; const c = r.stay.case_id; const papers = r.papers ?? [];
  if (!o && r.again) return (
    <div className="flex flex-wrap items-center gap-3 text-grid"><p className="min-w-0 flex-1 basis-64 text-slate-700">{r.again.open ? 'The theatre time was given back. The counsellor has the patient again and asks about a new date.' : 'The counsellor has closed the case.'}</p>{may.case ? <Link href={`/cases/${r.again.id}`} className={btn(r.again.open ? 'main' : 'plain')}><span>Open the new case</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}</div>);
  const rows: [string, React.ReactNode, boolean?][] = o ? [['Time', <span key="t" data-keep-words>{clock(o.at)} \u2013 {clock(o.end)}</span>], ['Surgeon', <span key="s" data-keep-words>{plain(r.stay.doctor)}</span>], ['Anaesthetist', o.anaesthetist ? <span key="a" data-keep-words>{plain(o.anaesthetist)}</span> : <span key="a">Not written yet</span>, !o.anaesthetist],
    ...(o.implant_needed ? [['Implant', <span key="i">{o.implant_ready ? 'Here' : 'Not here yet'}</span>, !o.implant_ready] as [string, React.ReactNode, boolean]] : []), ...(o.equipment ? [['Equipment', <span key="e" data-keep-words>{o.equipment}</span>] as [string, React.ReactNode]] : [])] : [];
  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-x-8 gap-y-2.5 sm:flex-row sm:items-start"><dl className="grid min-w-0 flex-1 grid-cols-2 gap-x-6 gap-y-1.5 text-grid sm:flex sm:flex-wrap">{rows.map(([k, v, bad]) => <div key={k}><dt className="text-xs text-slate-600">{k}</dt><dd className={cx('font-medium', bad && 'text-amber-800')}>{v}</dd></div>)}</dl>
        <div className="flex flex-wrap gap-1.5">{o && may.ot ? <Link href={`/ot/${o.id}`} className={btn('plain')}><span>{r.can.theatre ? 'Time, team and implant' : 'Open the operation'}</span><MoveRight className="h-4 w-4" aria-hidden /></Link> : !o && r.can.theatre ? <Link href={`/ot/new?patient=a:${r.stay.id}`} className={btn('main')}><span>Book the theatre</span><ArrowRight className="h-4 w-4" aria-hidden /></Link> : null}</div></div>
      {papers.length > 0 ? <div><p className="text-xs font-medium text-slate-600">Papers that are missing</p><ul className="mt-1 gap-x-8 text-grid lg:columns-2">{papers.map((p) => <li key={p.name} className="flex break-inside-avoid items-baseline gap-2 py-1"><span className={cx('min-w-0 flex-1', p.stuck && 'font-medium text-red-700')}>{p.name}</span><span className="shrink-0 text-xs text-slate-600">{p.desk}</span></li>)}</ul></div> : null}
      {c && may.case ? <Link href={`/cases/${c}?part=papers`} className="inline-flex min-h-9 items-center gap-1 text-grid font-medium text-teal-800 underline-offset-4 hover:underline"><span>{papers.length > 0 ? 'Tick the papers on the page of the operation' : 'Page of the operation'}</span><ArrowRight className="h-3.5 w-3.5" aria-hidden /></Link> : null}
    </div>
  );
}

const TEST: Record<string, [string, 'bad' | 'warn' | 'good' | 'none']> = { advised: ['Not planned yet', 'warn'], ordered: ['To do now', 'warn'], taken: ['Report awaited', 'warn'], reported: ['Doctor to see', 'warn'], seen: ['Seen by the doctor', 'good'], closed: ['Seen by the doctor', 'good'], declined: ['Does not want it', 'bad'] };
function Tests({ r, may, over, onDone }: Shared) {
  const list = r.tests ?? []; const [open, setOpen] = useState(list.length === 0 && r.can.order && !over ? 'new' : ''); const lists = useStayLists(r.stay.centre_id, open === 'new'); const [kind, setKind] = useState(''); const [soon, setSoon] = useState('routine'); const close = () => { setOpen(''); onDone(); };
  const line = (t: StayTest) => { const [w, tone] = TEST[t.status] ?? ['Open', 'none']; return (
    <li key={t.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5"><span className="min-w-0 flex-1 basis-48"><span className="font-medium" data-keep-words>{t.name}</span><span className="block text-xs text-slate-600"><span data-keep-words>{dayMonth(t.at)}, {clock(t.at)}</span>{t.note ? <span data-keep-words>. {t.note}</span> : null}</span></span>
      {t.critical ? <Chip tone="bad"><span>Critical</span></Chip> : t.urgency !== 'routine' && t.status === 'ordered' ? <Chip tone="warn"><span>{t.urgency === 'stat' ? 'At once' : 'Urgent'}</span></Chip> : null}<Chip tone={tone}><span>{w}</span></Chip>
      {t.status === 'reported' && r.can.see ? <Do what="test_seen" id={t.id} onDone={onDone}><input type="hidden" hidden name="step" value="fine" /><Go small wide={false}>The doctor has seen it</Go></Do> : null}
      {t.status === 'ordered' && r.can.orders ? <Act action={orderStep} fields={{ order_id: t.id, step: 'cancelled' }} onDone={onDone}><Go small wide={false} kind="plain">Cancel it</Go></Act> : null}
      {may.tests ? <Link href={`/diagnostics?open=order:${t.id}`} className="text-xs font-medium text-teal-800 underline-offset-4 hover:underline">Open</Link> : null}</li>); };
  return (
    <div className="space-y-3">
      {list.length > 0 ? <ul className="divide-y divide-line text-grid">{list.map(line)}</ul> : r.can.order ? null : <p className="text-grid text-slate-600">No test ordered in this stay.</p>}
      <Choices value={open} onPick={setOpen} list={[['new', 'Order a test', r.can.order && !over && list.length > 0]]} />
      {open === 'new' ? !lists ? <Wait /> : <Sheet><Act action={placeOrder} fields={{ admission_id: r.stay.id }} onDone={close} className="space-y-3"><Pick name="order_kind" label="What kind of test?" options={lists.kinds} value={kind} onPick={setKind} /><div className="grid gap-3 sm:grid-cols-2"><Field label="Which test?"><input name="test_name" required minLength={2} maxLength={120} list="known-tests" autoComplete="off" className={field} /></Field><Pick name="urgency" label="How soon?" options={[['routine', 'Routine'], ['urgent', 'Urgent'], ['stat', 'At once']]} value={soon} onPick={setSoon} /></div><datalist id="known-tests">{lists.tests.filter((t) => !kind || t.kind === kind).map((t) => <option key={`${t.kind}${t.name}`} value={t.name} />)}</datalist><Go wide={false}>Order the test</Go></Act></Sheet> : null}
    </div>
  );
}

function Opinions({ r, over, onDone }: Shared) {
  const [open, setOpen] = useState(r.opinions.length === 0 && r.can.plan && !over ? 'new' : ''); const lists = useStayLists(r.stay.centre_id, open === 'new'); const [spec, setSpec] = useState(''); const close = () => { setOpen(''); onDone(); }; const docs = lists?.doctors.filter((x) => x.speciality === spec) ?? [];
  return (
    <div className="space-y-3">
      {r.opinions.length > 0 ? <ul className="divide-y divide-line text-grid">{r.opinions.map((o) => (
        <li key={o.id} className="space-y-1.5 py-2"><p><b className="font-semibold" data-keep-words>{[plain(o.doctor), o.speciality].filter(Boolean).join(', ')}</b> <span className="text-xs text-slate-600" data-keep-words>{dayMonth(o.at)}, {clock(o.at)}</span></p><p data-keep-words>{o.reason}</p>
          {o.answer ? <p className="whitespace-pre-line rounded-md bg-teal-50 px-2.5 py-2" data-keep-words>{o.answer}</p> : null}
          {o.status === 'open' && r.can.plan ? open === o.id ? <Sheet><Act action={closeOpinion} fields={{ admission_id: r.stay.id, consult_id: o.id }} onDone={close} className="space-y-2.5"><Field label="What is the opinion?"><textarea name="note" required minLength={3} maxLength={1000} rows={2} className={area} /></Field><label className="flex min-h-9 items-center gap-2 text-grid"><input type="checkbox" name="cancel" value="yes" className="h-4 w-4" /><span>It is no longer needed (say why above)</span></label><Go wide={false}>Save</Go></Act></Sheet> : <button type="button" onClick={() => setOpen(o.id)} className={btn('plain')}>Write the opinion</button> : null}</li>))}</ul> : r.can.plan ? null : <p className="text-grid text-slate-600">Nobody was asked in this stay.</p>}
      <Choices value={open} onPick={setOpen} list={[['new', 'Ask another doctor', r.can.plan && !over && r.opinions.length > 0]]} />
      {open === 'new' ? !lists ? <Wait /> : <Sheet><Act action={askOpinion} fields={{ admission_id: r.stay.id }} onDone={close} className="space-y-3"><div className="grid gap-3 sm:grid-cols-2"><Field label="Which speciality?"><select name="speciality_id" required value={spec} onChange={(e) => setSpec(e.target.value)} className={field} data-keep-words><option value="" disabled data-words>Pick one</option>{lists.specialities.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>{docs.length > 0 ? <Field label="Which doctor?"><select name="consultant_id" defaultValue="" className={field} data-keep-words><option value="" data-words>Any doctor of this speciality</option>{docs.map((x) => <option key={x.id} value={x.id}>{plain(x.name)}</option>)}</select></Field> : null}</div><Field label="What do you want to know?"><textarea name="reason" required minLength={3} maxLength={500} rows={2} className={area} /></Field><Go wide={false}>Ask the doctor</Go></Act></Sheet> : null}
    </div>
  );
}

function Insurer({ r, may, over, onDone }: Shared) {
  const list = r.insurance ?? []; const cur = list.find((q) => ['to_send', 'sent', 'query'].includes(q.status)) ?? null; const rest = list.filter((q) => q !== cur); const [ask, setAsk] = useState(false);
  return (
    <div className="space-y-3">
      {cur ? <div className="overflow-hidden rounded-md border border-line bg-white [&>div]:border-b-0"><InsuranceStep key={`${cur.id}${cur.status}`} q={cur} onDone={onDone} /></div> : null}
      {rest.length > 0 ? <ul className="divide-y divide-line border-y border-line text-grid">{rest.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 py-1.5"><span className="min-w-0 flex-1"><span className="font-medium">{KIND[q.kind] ?? q.kind}</span><span data-keep-words>, {q.payer}</span></span><span className="text-slate-600">{STATUS[q.status] ?? q.status}</span>{q.given ? <span data-keep-words>{formatRupees(q.given)}{q.asked && q.asked !== q.given ? ` / ${formatRupees(q.asked)}` : ''}</span> : null}{q.decided_at ? <span className="text-xs text-slate-600" data-keep-words>{dayMonth(q.decided_at)}</span> : null}{may.request ? <Link href={`/cashless/${q.id}`} className="font-medium text-teal-800 underline-offset-4 hover:underline">Open</Link> : null}</li>)}</ul> : null}
      {cur || over ? null : ask ? <AskInsurer caseId={r.stay.case_id} stayId={r.stay.id} onClose={() => setAsk(false)} onDone={() => { setAsk(false); onDone(); }} /> : r.can.insure ? <button type="button" onClick={() => setAsk(true)} className={btn(list.length > 0 ? 'plain' : 'main', 'md')}>{list.length > 0 ? 'Ask for more, or for the final approval' : 'Start the request'}</button> : list.length === 0 ? <p className="text-grid text-slate-600">The insurance desk starts the request.</p> : null}
    </div>
  );
}

function Needs({ r, over, onDone }: Shared) {
  const [open, setOpen] = useState(''); const lists = useStayLists(r.stay.centre_id, open === 'ask'); const [type, setType] = useState(''); const [about, setAbout] = useState(''); const close = () => { setOpen(''); onDone(); }; const id = { admission_id: r.stay.id };
  return (
    <div className="space-y-3">
      {r.complaints.map((g) => <div key={g.id} className="rounded-md border border-red-300 p-3 text-grid"><p><b className="font-semibold">Complaint</b>, <span>{ABOUT[g.about] ?? g.about}</span>. <span className="text-xs text-slate-600" data-keep-words>{dayMonth(g.at)}, {clock(g.at)}</span></p>{g.detail ? <p data-keep-words>\u201c{g.detail}\u201d</p> : null}
        {r.can.service ? <Act action={closeComplaint} fields={{ ...id, complaint_id: g.id }} onDone={onDone} className="mt-2 flex flex-wrap items-end gap-2"><span className="min-w-0 flex-1 basis-56"><Field label="What was done about it?"><input name="note" required minLength={2} maxLength={500} autoComplete="off" className={field} /></Field></span><Go wide={false} kind="plain">Close the complaint</Go></Act> : null}</div>)}
      {r.requests.length > 0 ? <ul className="divide-y divide-line border-y border-line text-grid">{r.requests.map((q) => <li key={q.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 py-1.5"><span className="min-w-0 flex-1"><span className="font-medium">{q.name}</span>{q.note ? <span data-keep-words>. {q.note}</span> : null}<span className="block text-xs text-slate-600"><span data-keep-words>{dayMonth(q.at)}, {clock(q.at)}</span>{q.desk ? <>, <span>{q.desk}</span></> : null}</span></span>{r.can.service ? <Act action={closeRequest} fields={{ ...id, request_id: q.id }} onDone={onDone}><Go small wide={false}>Done</Go></Act> : null}</li>)}</ul> : r.complaints.length === 0 ? <p className="text-grid text-slate-600">Nothing is open.</p> : null}
      <Choices value={open} onPick={setOpen} list={[['ask', 'The patient needs something', r.can.service && !over], ['complain', 'Write down a complaint', r.can.service && !over]]} />
      {open === 'ask' ? !lists ? <Wait /> : <Sheet><Act action={raiseRequest} fields={id} onDone={close} className="space-y-3"><Pick name="type_code" label="What is needed?" options={lists.requests} value={type} onPick={setType} /><Field label="Note, if any"><input name="note" maxLength={300} autoComplete="off" className={field} /></Field><Go wide={false}>Send to the desk</Go></Act></Sheet> : null}
      {open === 'complain' ? <Sheet><Act action={openComplaint} fields={id} onDone={close} className="space-y-3"><Pick name="department" label="What is the complaint about?" options={Object.entries(ABOUT)} value={about} onPick={setAbout} /><Field label="What did they say?"><textarea name="detail" required minLength={2} maxLength={500} rows={2} className={area} /></Field><Go wide={false}>Save the complaint</Go></Act></Sheet> : null}
    </div>
  );
}

function Round({ r, onDone }: Shared) {
  const y = r.round; const fresh = Boolean(y && dayWord(y.at) === 'today'); const [open, setOpen] = useState(!fresh && r.can.service ? 'round' : ''); const [marks, setMarks] = useState<Record<string, string>>({});
  return (
    <div className="space-y-3">
      {y ? <div className="text-grid"><p className="flex flex-wrap gap-x-4 gap-y-1">{ROUND.map(([k, l]) => <span key={k}><span className="text-slate-600">{l}</span> <b className={cx('font-semibold', y[k] <= 3 && 'text-red-700')} data-keep-words>{y[k]}</b></span>)}</p>{y.comment ? <p className="mt-1" data-keep-words>\u201c{y.comment}\u201d</p> : null}<p className="mt-0.5 text-xs text-slate-600" data-keep-words>{dayMonth(y.at)}, {clock(y.at)}{y.by ? `, ${plain(y.by)}` : ''}</p></div> : null}
      <Choices value={open} onPick={setOpen} list={[['round', 'Do another round', r.can.service && fresh]]} />
      {open === 'round' ? <Act action={recordRound} fields={{ admission_id: r.stay.id }} onDone={() => { setOpen(''); setMarks({}); onDone(); }} className="space-y-3"><p className="text-xs text-slate-600">Ask the patient or family. 1 is poor, 5 is very good.</p><div className="grid gap-x-8 gap-y-2.5 sm:grid-cols-2">{ROUND.map(([k, l]) => <Pick key={k} name={k} label={l} small options={['1', '2', '3', '4', '5'].map((n): [string, string] => [n, n])} value={marks[k] ?? ''} onPick={(v) => setMarks((m) => ({ ...m, [k]: v }))} />)}</div><Field label="What did they say?"><textarea name="comment" maxLength={500} rows={2} className={area} /></Field><Go wide={false}>Save the round</Go></Act> : r.can.service || y ? null : <p className="text-grid text-slate-600">No round done yet.</p>}
    </div>
  );
}

const KINDS: [string, string][] = [['routine', 'Going home well'], ['against_advice', 'Against the doctor\u2019s advice'], ['referred_out', 'To another hospital'], ['death', 'Death']];
function Home({ r, now, over, onDone }: Shared) {
  const h = r.home; const id = r.stay.id; const [open, setOpen] = useState(''); const [kind, setKind] = useState('routine'); const [skip, setSkip] = useState<string | null>(null); const close = () => { setOpen(''); onDone(); }; const steps = h && h.status !== 'planned' ? h.steps : [];
  if (steps.length === 0) return over ? <p className="text-grid text-slate-600">The steps of going home were not used in this stay.</p> : (
    <div className="space-y-3">
      <Choices value={open} onPick={setOpen} list={[['fit', 'Fit to go home now', r.can.mark], ['day', r.home?.planned_on || r.stay.goes_on ? 'Change the day' : 'Plan the day', r.can.mark]]} />
      {open === 'fit' ? <Sheet><Act action={markFit} fields={{ admission_id: id }} onDone={close} className="space-y-3"><Pick name="discharge_type" label="How does the patient leave?" options={KINDS} value={kind} onPick={setKind} />{kind === DIED ? <p className="rounded-md border border-slate-300 bg-white px-3 py-2 text-grid text-slate-700">Every call, visit, test and operation that is still planned for this patient stops, and the family gets no messages from the app. The desks get the last steps.</p> : null}<Go wide={false}>{kind === DIED ? 'Write down the death' : 'Start going home'}</Go>{kind === DIED ? null : <p className="text-xs text-slate-600">Every desk gets its step at once, with a time limit.</p>}</Act></Sheet> : null}
      {open === 'day' ? <Sheet><Act action={planDischarge} fields={{ admission_id: id }} onDone={close} className="space-y-3"><DayPick name="planned_on" label="Which day?" value={r.home?.planned_on ?? r.stay.goes_on ?? ''} /><Go wide={false}>Save the day</Go></Act></Sheet> : null}
      {r.can.mark ? null : <p className="text-grid text-slate-600">The doctor or the ward says when the patient is fit to go. Then every desk gets its step.</p>}
    </div>);
  const line = (x: HomeStepRow) => { const due = x.status === 'pending' && x.started ? dueOf(x.due, null, now) : null; const can = r.can.home && x.status === 'pending' && !over; return (
    <li key={x.id} className="py-1.5"><div className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className={cx('grid h-5 w-5 shrink-0 place-items-center rounded-full border', x.status === 'done' ? 'border-brand bg-brand text-white' : x.status === 'skipped' ? 'border-slate-300 bg-slate-200 text-slate-600' : due?.tone === 'late' ? 'border-red-600 bg-red-100' : x.started ? 'border-amber-500 bg-amber-100' : 'border-dashed border-slate-300')} aria-hidden>{x.status === 'done' ? <Check className="h-3 w-3" strokeWidth={3} /> : x.status === 'skipped' ? <Minus className="h-3 w-3" /> : null}</span>
      <span className="min-w-0 flex-1 basis-36 leading-snug"><span className={cx('block', x.status === 'pending' ? 'font-medium' : 'text-slate-600')}>{x.name}</span><span className="block text-xs text-slate-600"><span className={x.mine && x.status === 'pending' ? 'font-medium text-teal-800' : undefined}>{x.desk}</span>{x.status === 'done' && x.done_at ? <span data-keep-words>, {clock(x.done_at)}{x.by ? `, ${plain(x.by)}` : ''}</span> : x.status === 'skipped' ? <>, <span>not needed</span>{x.note ? <span data-keep-words>: {x.note}</span> : null}</> : x.after ? <>, <span>comes after</span> <span>{x.after}</span></> : due ? <>, <span className={due.tone === 'late' ? 'font-semibold text-red-700' : ''}>{due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <><span>{due.word}</span> <span data-keep-words>{due.time}</span></>}</span></> : null}</span></span>
      {can ? <span className="flex items-center gap-1.5">{x.code === 'FEEDBACK' && r.can.survey ? <Link href={`/surveys/new?admission=${id}`} className={btn(x.mine ? 'main' : 'plain')}>Take feedback</Link> : <Act action={setStep} fields={{ step_id: x.id, status: 'done' }} onDone={onDone}><Go small wide={false} kind={x.mine ? 'main' : 'plain'}>Done</Go></Act>}<button type="button" aria-expanded={skip === x.id} onClick={() => setSkip(skip === x.id ? null : x.id)} className="min-h-9 px-1 text-xs font-medium text-slate-600 underline underline-offset-4">Not needed</button></span> : null}</div>
      {skip === x.id ? <Act action={setStep} fields={{ step_id: x.id, status: 'skipped' }} onDone={() => { setSkip(null); onDone(); }} className="mt-1.5 flex gap-1.5 pl-8"><input name="note" required maxLength={300} placeholder="Why is it not needed?" aria-label="Why is it not needed?" className={cx(field, 'min-w-0 flex-1')} /><Go wide={false} kind="plain">Save</Go></Act> : null}</li>); };
  return (
    <div className="space-y-3">
      <p className="text-grid text-slate-600">{h?.type && h.type !== 'routine' ? <><b className="font-semibold text-slate-900">{DISCHARGE_TYPE[h.type]}</b>. </> : null}{h?.fit_at ? <><span>{h.type === DIED ? 'Written down' : 'Fit since'}</span> <span data-keep-words>{dayMonth(h.fit_at)}, {clock(h.fit_at)}{h.by ? `, ${plain(h.by)}` : ''}</span></> : null}</p>
      {steps.every((x) => x.status !== 'pending') && !over && h && r.can.home ? <Act action={patientLeft} fields={{ case_id: h.id }} onDone={onDone} className="rounded-md border border-brand bg-teal-50 p-3"><p className="mb-2 text-head font-semibold text-teal-900">Everything is done.</p><Go wide={false}>{h.type === DIED ? 'The family has left' : 'Patient has left'}</Go></Act> : null}
      <ul className="gap-x-10 text-grid lg:columns-2 [&>li]:break-inside-avoid">{steps.map(line)}</ul>
    </div>
  );
}
