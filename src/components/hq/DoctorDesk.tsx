'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, BedDouble, Check, ChevronLeft, FileCheck2, FlaskConical, HeartPulse, PenLine, Stethoscope, Video, type LucideIcon } from 'lucide-react';
import Link from '@/components/shared/Link';
import { opensWith, visitKind, type Coming, type Day, type InOpd, type InTheatre } from '@/lib/doctor-day';
import { clock, dayWord, dueOf, span } from '@/lib/due';
import { plain, sexAge, type QueueRow } from '@/lib/line';
import { OT_STATUS } from '@/lib/ot';
import { callWord } from '@/lib/video';
import { CallIn, Consult } from './Consult';
import { WorkTitle } from './Grid';
import { useBackCloses, useLive, useNow } from './live';
import { Side } from './Side';
import { hour, hourOf } from './Theatre';
import { btn, Chip, cx, Panel, PanelHead } from './ui';

const longDay = (d: string) => new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${d}T00:00:00Z`));
const num = (t: string) => Number(t.slice(0, 2)) + Number(t.slice(3, 5)) / 60;
const ICON: Record<string, LucideIcon> = { TEST_SEE: FlaskConical, CRITICAL_RESULT: FlaskConical, CHECKLIST_ITEM: FileCheck2, CROSS_CONSULT: Stethoscope, SO_OPINION: Stethoscope };
const OP_LOOK: Record<string, string> = { out: 'border-slate-300 bg-slate-100 text-slate-600', booked: 'border-slate-300 bg-white text-slate-800', sent_for: 'border-teal-600 bg-teal-50 text-teal-950' };
type Tab = 'opd' | 'you' | 'bed' | 'ot';

/**
 * The doctor's whole day on one screen: who is waiting and why they come, the patient in the room with their story and the advice, and beside it what
 * else needs the doctor today. On the phone the lists come first, and a patient opens over them.
 */
export function DoctorDesk({ first, open: openAt }: { first: Day; open: string | null }) {
  const { data: d, load, stale } = useLive<Day>('/api/board?what=day', first, 30); const now = useNow(d.at); const [rev, setRev] = useState(0); const [tab, setTab] = useState<Tab>('opd');
  // The visit stays open while a report or a paper is looked at beside it, and what was ticked for one patient stays while another one is open.
  const [visit, setVisit] = useState<string | null>(() => opensWith(first, openAt).visit); const [beside, setBeside] = useState<string | null>(() => opensWith(first, openAt).beside); const [kept, setKept] = useState<string[]>([]); const [drafts, setDrafts] = useState<Record<string, boolean>>({}); const [touched, setTouched] = useState(Boolean(openAt)); /** On a phone: the doctor opened the visit, so closing a report leads back to it, and otherwise to the lists. */ const [mine, setMine] = useState(Boolean(openAt && visitKind(openAt))); const [note, setNote] = useState<string | null>(null);
  const [wide, setWide] = useState(false); useEffect(() => { const m = window.matchMedia('(min-width: 1280px)'); const on = () => setWide(m.matches); on(); m.addEventListener('change', on); return () => m.removeEventListener('change', on); }, []);
  const keep = (id: string | null) => { const u = new URL(window.location.href); if (id) u.searchParams.set('open', id); else u.searchParams.delete('open'); window.history.replaceState(window.history.state, '', u.pathname + u.search); };
  // Another patient starts at the top, also when the last form was long.
  const top = () => { if (window.innerWidth >= 1280 && window.scrollY > 60) window.scrollTo({ top: 0 }); };
  const show = useCallback((id: string) => { setTouched(true); setNote(null); keep(id); top(); if (visitKind(id)) { setMine(true); setBeside(null); setVisit((old) => { if (old && old !== id) setKept((k) => (k.includes(old) ? k : [...k, old])); return id; }); } else setBeside(id); }, []);
  const back = useCallback(() => { if (beside) { setBeside(null); keep(mine ? visit : null); if (!mine) setTouched(false); } else { setTouched(false); setMine(false); keep(null); } }, [beside, mine, visit]);
  useBackCloses(wide || !touched ? 0 : (mine && visit ? 1 : 0) + (beside ? 1 : 0), back);
  useEffect(() => { const esc = (e: KeyboardEvent) => { if (e.key === 'Escape' && !(e.target as HTMLElement).closest('input, select, textarea, [role=dialog]')) back(); }; window.addEventListener('keydown', esc); return () => window.removeEventListener('keydown', esc); }, [back]);
  const changed = () => { window.dispatchEvent(new Event('h1:changed')); setRev((n) => n + 1); void load(); };
  const saved = (from: string, called: string | null, name: string) => { setKept((k) => k.filter((x) => x !== from)); setDrafts((x) => ({ ...x, [from]: false })); changed(); if (called) { setVisit(`opd:${called}`); setBeside(null); keep(`opd:${called}`); setNote(name); top(); } };

  const room = d.opd.filter((v) => v.status === 'in_consult' || (v.status === 'consult_done' && !v.advised)); const wait = d.opd.filter((v) => v.status === 'waiting' || v.status === 'vitals_done'); const planning = d.opd.filter((v) => v.status === 'consult_done' && v.advised);
  const next = wait.find((v) => !v.video && `opd:${v.id}` !== visit) ?? null; const you = d.you.rows; const youRow = you.find((r) => r.id === beside) ?? null; const shown = visit && (wide || mine) ? Array.from(new Set([...kept.filter((k) => drafts[k]), visit])) : [];
  const after = (id: string) => { const i = you.findIndex((r) => r.id === id); const n = you[i + 1] ?? you.find((r) => r.id !== id); if (n) show(n.id); else back(); };
  const seen = d.gone.length + planning.length; const tabs: [Tab, string, number, boolean][] = [['opd', 'OPD', room.length + wait.length, false], ['you', 'For you', d.you.total ?? you.length, Boolean(d.you.late)], ['bed', 'In bed', d.stays.length, false], ['ot', 'Theatre', d.theatre.length, false]];

  return (
    <div>
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1"><h1 className="text-xl font-semibold tracking-tight">My day</h1><p className="text-grid text-slate-600"><span data-keep-words>{longDay(d.day)}</span>, <b className="font-semibold text-slate-900" data-keep-words>{wait.length}</b> <span>waiting</span>, <b className="font-semibold text-slate-900" data-keep-words>{d.expected.length}</b> <span>to come</span>, <b className="font-semibold text-slate-900" data-keep-words>{seen}</b> <span>seen</span>{d.unseen ? <>, <b className="font-semibold text-red-700" data-keep-words>{d.unseen}</b> <span className="text-red-700">left without being seen</span></> : null}{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The list may be old.</span> : null}</p></div>
      <DayLine d={d} now={now} on={beside} onOpen={show} />
      <div role="tablist" aria-label="My day" className="mt-3 grid grid-cols-4 gap-1 rounded-lg border border-line bg-white p-1 xl:hidden">{tabs.map(([k, l, n, late]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('flex h-11 items-center justify-center gap-1.5 rounded-md text-head', tab === k ? 'bg-brand font-semibold text-white' : 'text-slate-700')}><span className="truncate">{l}</span><span className={cx('text-xs tabular-nums', late && tab !== k && 'font-semibold text-red-700')} data-keep-words>{n}</span></button>)}</div>

      <div className="mt-3 grid grid-cols-1 items-start gap-3 xl:grid-cols-[288px_minmax(0,1fr)] min-[1360px]:grid-cols-[288px_minmax(0,1fr)_268px]">
        <Panel className={cx('xl:row-span-2 min-[1360px]:row-span-1 xl:sticky xl:top-[calc(68px+var(--alerts,0px))] xl:max-h-[calc(100dvh-84px-var(--alerts,0px))] xl:overflow-y-auto', tab !== 'opd' && 'max-xl:hidden')}>
          {room.length > 0 ? <><Group title="With you" /><ul className="divide-y divide-line">{room.map((v) => <Here key={v.id} v={v} now={now} on={visit === `opd:${v.id}` && !beside} draft={drafts[`opd:${v.id}`]} onPick={() => show(`opd:${v.id}`)} />)}</ul></> : null}
          <Group title="Waiting" n={wait.length} />
          {wait.length === 0 ? <p className="px-3 py-3 text-grid text-slate-600">Nobody is waiting for you.</p> : <ul className="divide-y divide-line">{wait.map((v, i) => <Here key={v.id} v={v} now={now} on={visit === `opd:${v.id}` && !beside} draft={drafts[`opd:${v.id}`]} onPick={() => show(`opd:${v.id}`)} call={i === 0 && room.length === 0 && !v.away && !v.video ? <CallIn visit={v.id} kind="plain" onDone={() => { show(`opd:${v.id}`); changed(); }}>Call in</CallIn> : null} />)}</ul>}
          {d.expected.length > 0 ? <><Group title="Coming today" n={d.expected.length} /><ul className="divide-y divide-line">{d.expected.map((a) => <Later key={a.id} a={a} now={now} on={visit === `appointment:${a.id}` && !beside} onPick={() => show(`appointment:${a.id}`)} />)}</ul></> : null}
          {seen > 0 ? <details className="group"><summary className="flex min-h-10 cursor-pointer list-none items-center gap-2 border-t border-line bg-slate-50 px-3 text-xs font-medium text-slate-600 xl:min-h-7 [&::-webkit-details-marker]:hidden"><ChevronLeft className="h-3.5 w-3.5 -rotate-180 transition-transform group-open:-rotate-90" aria-hidden /><span>Seen today</span><span data-keep-words>{seen}</span></summary>
            <ul className="divide-y divide-line">{[...planning.map((v) => ({ id: v.id, name: v.name, token: v.token, video: v.video, outcome: v.outcome, at: null as string | null })), ...d.gone.map((g) => ({ id: g.id, name: g.name, token: g.token, video: g.video, outcome: g.outcome, at: g.left_at }))].map((g) => <li key={g.id}><button type="button" onClick={() => show(`opd:${g.id}`)} aria-pressed={visit === `opd:${g.id}` && !beside} className={cx('flex w-full items-center gap-2.5 px-3 py-1.5 text-left max-xl:min-h-12', visit === `opd:${g.id}` && !beside ? 'bg-teal-50' : 'hover:bg-slate-50')}><Mark n={g.token} quiet video={g.video} /><span className="min-w-0 flex-1"><span className="block truncate text-grid font-medium" data-keep-words>{g.name}</span><span className="block truncate text-xs text-slate-600">{g.outcome ?? 'No advice written'}</span></span><span className="shrink-0 text-xs text-slate-600">{g.at ? <><span>Left</span> <span data-keep-words>{clock(g.at)}</span></> : 'At the front desk'}</span></button></li>)}</ul></details> : null}
        </Panel>

        <div className={cx('min-w-0', !wide && !touched && 'max-xl:hidden')}>
          {note ? <p role="status" className="mb-2 flex items-center gap-2 rounded-md bg-teal-50 px-3 py-2 text-grid text-teal-950 max-xl:fixed max-xl:inset-x-3 max-xl:bottom-20 max-xl:z-50 max-xl:shadow-lg"><span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-brand text-white" aria-hidden><Check className="h-3 w-3" strokeWidth={3} /></span><span><span>Saved for</span> <b className="font-semibold" data-keep-words>{plain(note)}</b></span></p> : null}
          {shown.map((id) => <div key={id} hidden={id !== visit || Boolean(beside)} className={cx('rounded-lg border border-line bg-white', id === visit && !beside && !wide && 'fixed inset-0 z-40 overflow-y-auto rounded-none border-0')}><Consult id={id} rev={rev} next={id.startsWith('opd:') ? next : null} onOpen={show} onCalled={changed} onDraft={(on) => setDrafts((x) => (Boolean(x[id]) === on ? x : { ...x, [id]: on }))} onSaved={(called, name) => saved(id, called, name)} onClose={back} /></div>)}
          {beside && (wide || touched) ? <>{visit && wide ? <button type="button" onClick={back} className={cx(btn('quiet'), 'mb-1.5 -ml-1')}><ChevronLeft className="h-4 w-4" aria-hidden /><span>Back to the patient in the OPD</span></button> : null}<Side key={beside} id={beside} rev={rev} row={youRow} run={false} onClose={back} onSaved={() => changed()} onSkip={() => after(beside)} onOpen={show} /></> : null}
          {!visit && !beside && wide ? <Panel className="px-6 py-16 text-center"><p className="text-head font-semibold">Nobody is waiting for you</p><p className="mt-1 text-grid text-slate-600">Patients show here when the front desk checks them in.</p></Panel> : null}
        </div>

        <div className="min-w-0 space-y-3 xl:col-start-2 min-[1360px]:col-start-3">
          <Panel className={cx(tab !== 'you' && 'max-xl:hidden')}><PanelHead title="For you" note={d.you.late ? <span className="font-medium text-red-700"><span data-keep-words>{d.you.late}</span> <span>late</span></span> : <span data-keep-words>{d.you.total ?? you.length}</span>}><Link href="/work" className={cx(btn('quiet'), '-mr-1.5 h-7 px-1.5 text-xs')}>As a list</Link></PanelHead>
            {you.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">No reports, papers or questions for you.</p> : <ul className="divide-y divide-line">{(wide ? you.slice(0, 7) : you).map((r) => <ForYou key={r.id} r={r} now={now} on={beside === r.id} onPick={() => show(r.id)} />)}</ul>}
            {wide && you.length > 7 ? <Link href="/work" className="flex items-center gap-1 border-t border-line px-3 py-2 text-grid font-medium text-teal-800 hover:bg-slate-50"><span>Show more</span> <span data-keep-words>({you.length - 7})</span></Link> : null}</Panel>
          <Panel className={cx(tab !== 'ot' && 'max-xl:hidden')}><PanelHead title="Theatre today" note={<span data-keep-words>{d.theatre.length}</span>} />
            {d.theatre.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">No operation today.</p> : <ul className="divide-y divide-line">{d.theatre.map((o) => <Operation key={o.id} o={o} now={now} on={beside === `theatre:${o.id}`} onPick={() => show(`theatre:${o.id}`)} />)}</ul>}</Panel>
          <Panel className={cx(tab !== 'bed' && 'max-xl:hidden')}><PanelHead title="In bed" note={<><span data-keep-words>{d.stays.length}</span>{d.stays.some((s) => s.no_plan) ? <>, <span className="font-medium text-amber-800"><span data-keep-words>{d.stays.filter((s) => s.no_plan).length}</span> <span>without a plan today</span></span></> : null}</>} />
            {d.stays.length === 0 ? <p className="px-3 py-4 text-grid text-slate-600">No patient of yours is in bed.</p> : <ul className="divide-y divide-line">{d.stays.map((s) => <li key={s.id}><button type="button" onClick={() => show(`stay:${s.id}`)} aria-pressed={beside === `stay:${s.id}`} className={cx('flex w-full items-center gap-2.5 px-3 py-1.5 text-left max-xl:min-h-14', beside === `stay:${s.id}` ? 'bg-teal-50' : 'hover:bg-slate-50')}><span className={cx('w-[52px] shrink-0 rounded px-1 py-0.5 text-center text-xs font-semibold tabular-nums', s.no_plan ? 'bg-amber-100 text-amber-950' : 'bg-slate-100')} data-keep-words>{s.ticket ?? '–'}</span><span className="min-w-0 flex-1"><span className="block truncate text-grid font-medium" data-keep-words>{s.name}</span><span className="block truncate text-xs text-slate-600"><span>Day</span> <span data-keep-words>{s.day}</span>{s.home_on ? <>, <span>home</span> <span data-keep-words>{dayWord(s.home_on)}</span></> : null}{s.what ? <span data-keep-words>, {s.what}</span> : null}</span></span>{s.no_plan ? <span className="sr-only">No plan written today</span> : null}</button></li>)}</ul>}</Panel>
          {d.deciding.n > 0 ? <Link href="/cases" className={cx('flex items-center gap-2.5 rounded-lg border border-line bg-white px-3 py-2.5 text-grid hover:border-brand', tab !== 'you' && 'max-xl:hidden')}><HeartPulse className="h-4 w-4 shrink-0 text-slate-500" aria-hidden /><span className="min-w-0 flex-1"><b className="font-semibold" data-keep-words>{d.deciding.n}</b> <span>{d.deciding.n === 1 ? 'patient has not had the operation you advised' : 'patients have not had the operation you advised'}</span>{d.deciding.late ? <span className="block text-xs font-medium text-red-700"><span data-keep-words>{d.deciding.late}</span> <span>late</span></span> : null}</span><ArrowRight className="h-4 w-4 shrink-0 text-slate-400" aria-hidden /></Link> : null}
        </div>
      </div>
    </div>
  );
}

const Group = ({ title, n }: { title: string; n?: number }) => <p className="flex items-center gap-1.5 border-t border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 first:rounded-t-lg first:border-t-0 xl:sticky xl:top-0 xl:z-[1]"><span>{title}</span>{n !== undefined ? <span data-keep-words>{n}</span> : null}</p>;
const Mark = ({ n, bad, quiet, pr, video }: { n: number; bad?: boolean; quiet?: boolean; pr?: boolean; /** By video: a camera in place of the token. */ video?: boolean }) => <span className={cx('mt-0.5 grid h-7 min-w-[28px] shrink-0 place-items-center rounded-md px-1 text-grid font-bold tabular-nums', bad ? 'bg-red-100 text-red-900' : pr ? 'bg-brand text-white' : quiet ? 'bg-slate-100 text-slate-600' : 'bg-slate-100 text-slate-900')} data-keep-words>{video ? <><Video className="h-4 w-4" aria-hidden /><span className="sr-only" data-words>Video visit</span></> : n}</span>;
/** Why the patient is here, or whether they have been here before when nobody wrote it down. */
const Why = ({ why, last, type }: { why: string | null; last: string | null; type: string | null }) => <><span className="block truncate text-xs text-slate-700">{why ? <span data-keep-words>{why.replace(/^Come back to see .*?(?=Report to discuss)/, '')}</span> : last ? 'Comes again' : type ?? 'New visit'}</span><span className="block truncate text-xs text-slate-500">{last ? <><span>Last visit</span> <span data-keep-words>{dayWord(last)}</span></> : 'First visit'}</span></>;

function Here({ v, now, on, draft, onPick, call }: { v: InOpd; now: number; on: boolean; draft?: boolean; onPick: () => void; call?: React.ReactNode }) {
  const m = Math.max(0, now - Date.parse(v.since)); const inside = v.status === 'in_consult' || v.status === 'consult_done'; const bad = !inside && m > 45 * 60_000;
  return (
    <li className={cx(on ? 'bg-teal-50 shadow-[inset_3px_0_0_#0f766e]' : 'hover:bg-slate-50')}><button type="button" onClick={onPick} aria-pressed={on} className="flex w-full items-start gap-2.5 px-3 py-2 text-left"><Mark n={v.token} bad={bad} pr={v.pr > 0} video={v.video} />
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5"><span className="min-w-0 truncate text-grid font-semibold" data-keep-words>{v.name}</span><span className="shrink-0 text-xs text-slate-500" data-keep-words>{sexAge(v.age ?? null, v.sex ?? null)}</span><span className={cx('ml-auto shrink-0 text-xs tabular-nums', bad ? 'font-semibold text-red-700' : m > 20 * 60_000 && !inside ? 'font-medium text-amber-800' : 'text-slate-600')} data-keep-words>{span(m)}</span></span><Why why={v.why} last={v.last_on} type={v.type} />
        {v.ready > 0 || draft || v.tier || v.away ? <span className="mt-0.5 flex flex-wrap gap-1">{v.away ? <Chip tone="warn"><span>Not there when called</span></Chip> : null}{v.ready > 0 ? <Chip tone="warn"><FlaskConical className="h-3 w-3" aria-hidden /><span data-keep-words>{v.ready}</span> <span>{v.ready === 1 ? 'report ready' : 'reports ready'}</span></Chip> : null}{draft ? <Chip tone="info"><PenLine className="h-3 w-3" aria-hidden /><span>Not saved yet</span></Chip> : null}{v.tier ? <Chip><span>{v.tier}</span></Chip> : null}</span> : null}</span></button>
      {call ? <div className="px-3 pb-2 pl-[50px]">{call}</div> : null}</li>
  );
}

function Later({ a, now, on, onPick }: { a: Coming; now: number; on: boolean; onPick: () => void }) {
  const late = now - Date.parse(a.at) > 15 * 60_000;
  return (
    <li><button type="button" onClick={onPick} aria-pressed={on} className={cx('flex w-full items-start gap-2.5 px-3 py-1.5 text-left max-xl:min-h-14', on ? 'bg-teal-50 shadow-[inset_3px_0_0_#0f766e]' : 'hover:bg-slate-50')}><span className={cx('w-[58px] shrink-0 pt-px text-xs tabular-nums', late ? 'font-semibold text-amber-800' : 'text-slate-600')} data-keep-words>{clock(a.at)}</span>
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5"><span className="min-w-0 truncate text-grid font-medium" data-keep-words>{a.name}</span><span className="shrink-0 text-xs text-slate-500" data-keep-words>{sexAge(a.age ?? null, a.sex ?? null)}</span>{a.video ? <Chip tone={callWord(a.call).tone} className="ml-auto"><span>{callWord(a.call).word}</span></Chip> : late ? <span className="ml-auto shrink-0 text-xs font-medium text-amber-800">Not here yet</span> : null}</span><Why why={a.why} last={a.last_on} type={a.type} /></span></button></li>
  );
}

function ForYou({ r, now, on, onPick }: { r: QueueRow; now: number; on: boolean; onPick: () => void }) {
  const Icon = ICON[r.code ?? ''] ?? FileCheck2; const due = dueOf(r.due, null, now);
  return (
    <li><button type="button" onClick={onPick} aria-pressed={on} className={cx('flex w-full items-start gap-2.5 px-3 py-2 text-left', on ? 'bg-teal-50 shadow-[inset_3px_0_0_#0f766e]' : 'hover:bg-slate-50')}><Icon className={cx('mt-0.5 h-4 w-4 shrink-0', r.late ? 'text-red-700' : 'text-slate-500')} aria-hidden />
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-1.5"><span className="min-w-0 truncate text-grid font-semibold" data-keep-words>{r.name}</span>{due ? <span className={cx('ml-auto shrink-0 text-xs', due.tone === 'late' ? 'font-semibold text-red-700' : 'text-slate-600')}>{due.tone === 'late' ? <><span data-keep-words>{due.time}</span> <span>late</span></> : <span data-keep-words>{due.time}</span>}</span> : null}</span><span className="block truncate text-xs text-slate-700"><WorkTitle title={r.title ?? r.type ?? ''} /></span>{r.steps && r.steps > 1 ? <span className="block text-xs text-slate-500">+<span data-keep-words>{r.steps - 1}</span> <span>more for this patient</span></span> : null}</span></button></li>
  );
}

function Operation({ o, now, on, onPick }: { o: InTheatre; now: number; on: boolean; onPick: () => void }) {
  const late = o.status === 'booked' && now > Date.parse(o.at) + 15 * 60_000; const going = !['booked', 'sent_for', 'out'].includes(o.status);
  return (
    <li><button type="button" onClick={onPick} aria-pressed={on} className={cx('flex w-full items-start gap-2.5 px-3 py-2 text-left max-xl:min-h-14', on ? 'bg-teal-50 shadow-[inset_3px_0_0_#0f766e]' : 'hover:bg-slate-50')}><span className={cx('w-[58px] shrink-0 pt-px text-xs tabular-nums', late ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words>{clock(o.at)}</span>
      <span className="min-w-0 flex-1"><span className="block truncate text-grid font-medium" data-keep-words>{o.name}</span><span className="block truncate text-xs text-slate-700" data-keep-words>{o.what}</span><span className={cx('block truncate text-xs', o.implant === false && o.status === 'booked' ? 'font-medium text-amber-800' : 'text-slate-500')}><span data-keep-words>{o.theatre}</span>, <span>{o.implant === false && o.status === 'booked' ? 'implant not here' : late ? 'late' : going || o.status === 'out' ? OT_STATUS[o.status] : o.ticket ? 'in bed' : 'not admitted yet'}</span></span></span></button></li>
  );
}

/** The day as one line: the hours of the OPD, the operations, who is still to come, and the red mark is now. */
function DayLine({ d, now, on, onOpen }: { d: Day; now: number; on: string | null; onOpen: (id: string) => void }) {
  const at = (iso: string) => hourOf(iso, d.day); const items = useMemo(() => [...d.theatre.map((o) => [at(o.at), at(o.to)]), ...d.expected.map((a) => [at(a.at), at(a.at) + 0.25]), ...d.hours.map((h) => [num(h.from), num(h.to)])], [d]); // eslint-disable-line react-hooks/exhaustive-deps
  const from = Math.max(0, Math.floor(Math.min(8, ...items.map((i) => i[0])))); const to = Math.min(26, Math.ceil(Math.max(20, ...items.map((i) => i[1])))); const x = (h: number) => ((Math.min(to, Math.max(from, h)) - from) / (to - from)) * 100; const n = hourOf(new Date(now).toISOString(), d.day);
  if (items.length === 0) return null;
  return (
    <div className="mt-2 hidden rounded-lg border border-line bg-white px-3 pb-2 pt-1 lg:block"><div className="relative h-[46px]">
      {Array.from({ length: to - from }, (_, i) => from + i).map((h) => <span key={h} className="absolute inset-y-0 border-l border-line pl-1 text-tiny text-slate-500" style={{ left: `${x(h)}%` }} data-keep-words>{hour(h)}</span>)}
      {d.hours.map((h) => <span key={h.from + h.centre} title={`OPD ${h.from} - ${h.to}`} className="absolute bottom-0 h-7 rounded bg-teal-50 px-1.5 text-tiny leading-7 text-teal-900" style={{ left: `${x(num(h.from))}%`, width: `${x(num(h.to)) - x(num(h.from))}%` }}>OPD</span>)}
      {d.expected.map((a) => <span key={a.id} title={`${clock(a.at)} ${a.name}`} className="absolute bottom-1 h-5 w-1 rounded-sm bg-teal-600" style={{ left: `${x(at(a.at))}%` }} data-keep-words><span className="sr-only">{clock(a.at)}</span></span>)}
      {d.theatre.map((o) => { const late = o.status === 'booked' && now > Date.parse(o.at) + 15 * 60_000; return <button key={o.id} type="button" onClick={() => onOpen(`theatre:${o.id}`)} aria-pressed={on === `theatre:${o.id}`} title={[o.name, o.what, o.theatre, `${clock(o.at)} - ${clock(o.to)}`].filter(Boolean).join(', ')} className={cx('absolute bottom-0 h-7 truncate rounded border border-l-[3px] px-1.5 text-left text-tiny font-medium leading-6', late ? 'border-red-600 bg-red-50 text-red-900' : OP_LOOK[o.status] ?? 'border-teal-800 bg-brand text-white')} style={{ left: `${x(at(o.at))}%`, width: `max(calc(${x(at(o.to)) - x(at(o.at))}% - 2px), 28px)` }} data-keep-words>{plain(o.name)}</button>; })}
      {n >= from && n <= to ? <span className="pointer-events-none absolute inset-y-0 w-0.5 bg-red-600" style={{ left: `${x(n)}%` }} aria-hidden /> : null}
    </div></div>
  );
}
