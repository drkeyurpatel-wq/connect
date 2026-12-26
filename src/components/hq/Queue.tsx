'use client';

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { BrainCircuit, ChevronLeft, ChevronRight, Download, MapPin, PlayCircle, RotateCw, Search, UserRoundPlus, X } from 'lucide-react';
import { clock, dayMonth, daysFrom, dayWord, dueOf, plannedDay, span } from '@/lib/due';
import { formatRupeesShort } from '@/lib/format';
import { firstSort, HINT, NO_FILTER, PAYER, place, placeOnLine, plain, sexAge, SORT_OF, stageLabel, stopOf, STOPS, writeParams, type ColKey, type Facet, type ListKey, type QueueData, type QueueParams, type QueueRow } from '@/lib/line';
import { poll } from '@/lib/presence';
import type { Start } from '@/lib/start';
import { giveTasks, staffFor } from '@/app/(staff)/queue-actions';
import Link from '@/components/shared/Link';
import { ICONS } from '@/components/staff/icons';
import { DueHere } from './Coming';
import { Grid, Two, WorkTitle, type Col } from './Grid';
import { HereChip, HereWord } from './Here';
import { MiniLine } from './Line';
import { useBackCloses, useNow } from './live';
import { Side } from './Side';
import { btn, Chip, cx, INK, Panel, Risk, riskTone } from './ui';
import { StateLine } from './Wish';

/** Whether a row is the patient whose step is open: any of the desk's steps for that patient counts. */
const holds = (r: QueueRow, open: string | null) => open !== null && (r.id === open || Boolean(r.tasks?.includes(open.replace(/^task:/, ''))));

type View = { key: string; label: string; always?: boolean };
const VIEWS: View[] = [{ key: '', label: 'Everyone', always: true }, { key: 'now', label: 'Needs us now', always: true }, { key: 'here', label: 'Here now' }, { key: 'late', label: 'Late', always: true }, { key: 'high', label: 'High risk', always: true }, { key: 'me', label: 'Mine' }, { key: 'nobody', label: 'No person yet' }];
const MY_VIEWS: View[] = [{ key: '', label: 'To do now', always: true }, { key: 'here', label: 'Here now' }, { key: 'late', label: 'Late', always: true }, { key: 'high', label: 'High risk' }, { key: 'up', label: 'Sent up to me' }, { key: 'desk', label: 'Whole desk', always: true }, { key: 'later', label: 'Later', always: true }];

const when = (r: QueueRow, now: number) => { const v = r.at ?? r.plan_on; if (!v) return null; const n = daysFrom(v, now); return { day: n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : n === -1 ? 'Yesterday' : dayMonth(v), time: r.at ? clock(r.at) : null, past: n < 0 }; };
export function DueCell({ r, now }: { r: Pick<QueueRow, 'due' | 'late_from' | 'nobody'>; now: number }) {
  if (r.nobody) return <span className="text-xs font-semibold text-red-700">Nobody has it</span>;
  const day = r.due ? null : plannedDay(r.late_from); const word = day ? dayWord(day, now) : '';
  if (day && word !== 'yesterday' && Date.parse(r.late_from!) > now) return <span className="text-xs text-slate-600">{word === 'today' ? <span>Today</span> : word === 'tomorrow' ? <span>Tomorrow</span> : <span data-keep-words>{word}</span>}</span>;
  const d = dueOf(r.due ?? r.late_from, null, now); if (!d) return <span className="text-xs text-slate-500">No time set</span>;
  return <span className={cx('text-xs', d.tone === 'late' ? 'font-semibold text-red-700' : d.tone === 'soon' ? 'font-semibold text-amber-800' : 'text-slate-600')}>{d.tone === 'late' ? <><span>{d.time}</span> <span>late</span></> : d.tone === 'soon' ? <><span>in</span> <span>{d.time}</span></> : d.word === 'Tomorrow' ? <><span>Tomorrow</span></> : <span data-keep-words>{d.time}</span>}</span>;
}

/** A filter that was set by a question or a link, with a way to take it off. */
function Off({ onOff, children }: { onOff: () => void; children: React.ReactNode }) {
  return <span className="flex h-10 items-center gap-1 rounded-md bg-ai-50 pl-2.5 pr-1 text-grid text-ai-800 ring-1 ring-inset ring-ai-200 md:h-8"><span>{children}</span><button type="button" onClick={onOff} aria-label="Take this filter off" className="grid h-7 w-7 place-items-center rounded hover:bg-ai-100 md:h-6 md:w-6"><X className="h-3.5 w-3.5" aria-hidden /></button></span>;
}

/** The cells of a list, in the order each stop asks for them. */
function columns(keys: ColKey[], list: ListKey, network: boolean, whenLabel: string, now: number): Col<QueueRow>[] {
  const across = list === 'mine' || list === 'late' || list === 'risk';
  const where = (r: QueueRow) => (network ? [plain(r.doctor), place(r.centre)] : [plain(r.doctor)]).filter(Boolean).join(', ');
  const all: Record<ColKey, Col<QueueRow>> = {
    risk: { key: 'risk', label: 'Risk', w: 54, sort: true, cell: (r) => (r.risk > 0 ? <Risk v={r.risk} /> : <span className="text-xs text-slate-500">–</span>) },
    ticket: { key: 'ticket', label: list === 'opd' ? 'Token' : 'Bed', w: 66, cell: (r) => <span className="font-semibold tabular-nums" data-keep-words>{r.ticket?.replace(/^Token /, '') ?? '–'}</span> },
    patient: { key: 'patient', label: 'Patient', w: 146, grow: true, sort: true, cell: (r) => (r.pid ? <Two a={<span data-keep-words><b className="font-semibold">{r.name}</b> <span className="text-xs text-slate-500">{sexAge(r.age, r.sex)}</span></span>} b={r.here ? <HereChip h={r.here} /> : <span data-keep-words>{r.h1}</span>} /> : <Two a={<b className="font-semibold"><WorkTitle title={r.title ?? r.type ?? ''} /></b>} b={r.what && r.what !== r.title ? <span data-keep-words>{r.what}</span> : r.type === r.title ? null : r.type} />) },
    what: { key: 'what', label: 'What for', w: 150, grow: true, cell: (r) => (r.pid ? <Two a={<span>{plain(r.what ?? r.type)}</span>} b={<span data-keep-words>{where(r)}</span>} /> : <span className="text-xs text-slate-600" data-keep-words>{network ? place(r.centre) : '–'}</span>) },
    // In the list of one stop every patient stands at that stop: the step in words says more than the line would.
    where: across ? { key: 'where', label: 'Where', w: 118, sort: true, cell: (r) => (placeOnLine(r.stop) < 0 ? <span className="text-xs text-slate-600">{r.pid ? r.type : '–'}</span> : <MiniLine at={placeOnLine(r.stop)} of={10} tone={r.late ? 'bad' : dueOf(r.due, null, now)?.tone === 'soon' ? 'warn' : 'none'} label={stageLabel(r.stop, r.stage)} under />) }
      : { key: 'where', label: 'Step', w: 124, sort: true, cell: (r) => <span className={cx('text-xs font-medium', r.late ? 'text-red-700' : dueOf(r.due, null, now)?.tone === 'soon' ? 'text-amber-800' : 'text-slate-700')}>{stageLabel(r.stop, r.stage)}</span> },
    next: { key: 'next', label: 'Next step', w: 140, grow: true, cell: (r) => (r.task && !r.pid ? <Two a={<span className="text-slate-700">{r.staff ? <span data-keep-words>{plain(r.staff)}</span> : <span>{r.desk}</span>}</span>} b={null} /> : r.task ? <Two a={<WorkTitle title={r.title ?? r.type ?? ''} />} b={<>{(r.steps ?? 1) > 1 ? <span className="mr-1.5 font-medium text-slate-800"><span data-keep-words>+{(r.steps ?? 1) - 1}</span> <span>more for this patient</span></span> : null}{(r.steps ?? 1) > 1 ? null : r.stop === 'enquiry' && r.state && r.state_on ? <span className="font-medium text-teal-900"><StateLine state={r.state} on={r.state_on} /></span> : r.staff ? <span data-keep-words>{plain(r.staff)}</span> : <span>{r.desk}</span>}</>} /> : r.nobody ? <Two a={<span className="font-medium text-red-700">Nobody is on it</span>} b={r.state} /> : HINT[`${r.stop}.${r.stage}`] && !(r.stop === 'bed' && r.state) ? <Two a={<span className="text-slate-700">{HINT[`${r.stop}.${r.stage}`]}</span>} b={null} /> : <Two a={<span className="text-slate-600"><span>{r.state ?? 'Nothing to do now'}</span>{r.state_on ? <span data-keep-words> {dayMonth(r.state_on)}</span> : null}</span>} b={null} />) },
    when: { key: 'when', label: whenLabel, w: 86, sort: true, cell: (r) => { if (r.stage === 'coming' && r.at) return <Two a={<DueHere at={r.at} now={now} />} b={<span data-keep-words>{clock(r.at)}</span>} />; if (list === 'arrivals' && r.stop === 'bed') return <Two a={<span className="font-medium">Here now</span>} b={<span>{r.since ? span(now - Date.parse(r.since)) : null}</span>} />; const w = when(r, now); return w ? <Two a={<span className={w.past ? INK.bad : ''}>{w.day}</span>} b={w.time ? <span data-keep-words>{w.time}</span> : null} /> : <span className="text-xs text-slate-500">No date</span>; } },
    since: { key: 'since', label: list === 'opd' ? 'Here for' : list === 'insurance' ? 'Open for' : list === 'bed' ? 'In bed for' : 'Since', w: 72, sort: true, cell: (r) => <span className="text-xs text-slate-600">{r.since ? span(now - Date.parse(r.since)) : '–'}</span> },
    due: { key: 'due', label: 'Due', w: 102, sort: true, cell: (r) => <DueCell r={r} now={now} /> },
    payer: { key: 'payer', label: list === 'arrivals' ? 'Pays with' : 'Insurer', w: 150, grow: true, cell: (r) => <Two a={r.payer ? <span data-keep-words>{r.payer}</span> : <span>{PAYER[r.payer_type ?? ''] ?? '–'}</span>} b={list === 'arrivals' ? null : <span data-keep-words>{r.what}</span>} /> },
    value: { key: 'value', label: 'Value', w: 72, right: true, sort: true, cell: (r) => <span data-keep-words>{r.value ? formatRupeesShort(r.value) : '–'}</span> },
  };
  return keys.map((k) => all[k]);
}

/** On a quiet day, and on the first day of a hospital, the list is empty: what the desk can begin with. */
function Starts({ of }: { of: Start[] }) {
  return (
    <>
      <p className="mt-1 text-grid text-slate-600">New work comes here by itself. You can start with:</p>
      <ul className="mx-auto mt-4 grid max-w-3xl grid-cols-1 gap-2 text-left sm:flex sm:flex-wrap sm:justify-center">{of.map((s) => { const Icon = ICONS[s.icon] ?? ICONS.work; return (
        <li key={s.key} className="sm:w-60"><Link href={s.href} className="flex h-full items-start gap-3 rounded-lg border border-line px-3 py-3 hover:border-brand hover:bg-teal-50"><Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden /><span className="min-w-0"><span className="block text-grid font-semibold text-slate-900">{s.label}</span><span className="mt-0.5 block text-xs text-slate-600">{s.help}</span></span></Link></li>); })}</ul>
    </>
  );
}

export type QueueProps = {
  list: ListKey; title: string; none: string; centre: string | null; network: boolean; role: string | null; /** The desk a manager is looking at, kept in the address. */ desk?: string | null; first: QueueData; params: QueueParams; open: string | null;
  can: { give: boolean; download: boolean; money: boolean }; actions?: React.ReactNode; above?: React.ReactNode; /** What the desk can begin with when nothing is waiting. */ start?: Start[];
};

/**
 * The work queue every department uses. The database sorts, filters and pages; the screen keeps the list, the chosen patient and the
 * call side by side, so nobody has to leave the list to do the next step.
 */
export function Queue({ list, title, none, centre, network, role, desk, first, params, open: openAt, can, actions, above, start }: QueueProps) {
  const [data, setData] = useState(first); const [p, setP] = useState(params); const [open, setOpen] = useState<string | null>(openAt); const [picked, setPicked] = useState(new Set<string>());
  const [busy, setBusy] = useState(false); const [problem, setProblem] = useState<string | null>(null); const [text, setText] = useState(params.q); const [run, setRun] = useState(false); const [rev, setRev] = useState(0); const [given, setGiven] = useState<{ n: number; who: string } | null>(null);
  const facets = useRef(first.facets); const asked = useRef(0); const now = useRef({ p, open }); now.current = { p, open }; const who = useRef<string | null>(null);
  const base = `list=${list}${centre ? `&centre=${centre}` : ''}${role && list === 'mine' ? `&role=${role}` : ''}`;
  const cross = list === 'mine' || list === 'late' || list === 'risk'; const stop = stopOf(list);

  const load = useCallback(async (next: QueueParams, quiet = false): Promise<QueueData | null> => {
    const mine = ++asked.current; if (!quiet) setBusy(true);
    try {
      const r = await poll(`/api/queue?${base}${writeParams(next).replace('?', '&')}`); const d = await r.json();
      if (mine !== asked.current) return null;
      if (!r.ok) { setProblem(d.error ?? 'The list could not be loaded.'); return null; }
      setProblem(null); setData(d as QueueData); return d as QueueData;
    } catch { if (mine === asked.current) setProblem('No connection. The list may be old.'); return null; } finally { if (mine === asked.current) setBusy(false); }
  }, [base]);
  const put = useCallback((next: QueueParams, at: string | null) => { const q = writeParams(next, { desk: desk ?? null, open: at }); window.history.replaceState(window.history.state, '', window.location.pathname + q); }, [desk]);
  const change = useCallback((part: Partial<QueueParams>) => { const next = { ...now.current.p, page: 0, ...part }; setP(next); setPicked(new Set()); put(next, now.current.open); void load(next); }, [load, put]);
  const show = useCallback((id: string | null) => { setOpen(id); if (!id) setRun(false); put(now.current.p, id); }, [put]);
  useBackCloses(open ? 1 : 0, () => show(null));

  // The list stays fresh by itself: once a minute while the tab is in front, and as soon as the person comes back to it.
  useEffect(() => {
    const tick = () => { if (document.visibilityState === 'visible') void load(now.current.p, true); };
    const t = setInterval(tick, 60_000); document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', tick); };
  }, [load]);
  useEffect(() => { if (text === p.q) return; const t = setTimeout(() => change({ q: text.trim() }), 300); return () => clearTimeout(t); }, [text, p.q, change]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, select, textarea, [role=dialog]')) return;
      const i = data.rows.findIndex((r) => holds(r, open));
      if (e.key === 'ArrowDown' || e.key === 'j') { const n = data.rows[Math.min(i + 1, data.rows.length - 1)]; if (n) { e.preventDefault(); show(n.id); } }
      if (e.key === 'ArrowUp' || e.key === 'k') { const n = data.rows[Math.max(i - 1, 0)]; if (n) { e.preventDefault(); show(n.id); } }
      if (e.key === 'Escape' && open) show(null);
    };
    window.addEventListener('keydown', onKey); return () => window.removeEventListener('keydown', onKey);
  }, [data.rows, open, show]);

  // The patient beside the list. The row's first step can change while the patient is open, so the patient counts, not only the step.
  const current = data.rows.find((r) => holds(r, open)) ?? (open && who.current ? data.rows.find((r) => r.pid === who.current) : undefined) ?? null; if (current) who.current = current.pid;
  /** After a step is saved the list is read again. While the desk has more to do for the same patient, that comes up next. In a run the next
   *  patient follows; otherwise the panel stays and shows who has the patient now. */
  const saved = useCallback(async (finished?: string) => {
    const rows = data.rows; const at = now.current.open; const i = rows.findIndex((r) => holds(r, at) || (r.pid !== null && r.pid === who.current)); const here = i < 0 ? null : rows[i]; const after = [...rows.slice(i + 1), ...rows.slice(0, Math.max(i, 0))].map((r) => r.id);
    window.dispatchEvent(new Event('h1:changed')); const d = await load(now.current.p, true); if (now.current.open !== at) return; const did = finished ?? at?.replace(/^task:/, '');
    const left = (here?.tasks ?? []).filter((t) => t !== did); const same = here?.pid && d ? d.rows.find((r) => r.pid === here.pid) : null; const rest = same?.tasks?.filter((t) => left.includes(t)) ?? [];
    if (rest.length > 0) { if (at?.startsWith('task:') && rest.includes(at.slice(5))) setRev((n) => n + 1); else show(`task:${same?.task && rest.includes(same.task) ? same.task : rest[0]}`); return; }
    // The same patient can go on under a new step of this list: arrived, and now a bed. That step comes up by itself.
    if (same && at && same.id !== at && list !== 'mine' && !rows.some((r) => r.id === same.id)) { show(same.id); setRev((n) => n + 1); return; }
    setRev((n) => n + 1); if (run) show((d ? after.find((id) => d.rows.some((r) => r.id === id && r.pid !== here?.pid)) : after[0]) ?? null);
  }, [data.rows, load, show, run, list]);

  const sort = p.sort ? { key: p.sort, up: p.up } : null; const s0 = firstSort(list); const time = useNow(data.at, 30);
  const cols = useMemo(() => columns(cross ? (can.money && list !== 'mine' ? ['risk', 'patient', 'what', 'where', 'next', 'due', 'value'] : ['risk', 'patient', 'what', 'where', 'next', 'due']) : (stop?.cols ?? []).filter((c) => c !== 'value' || can.money), list, network, stop?.when ?? 'When', time), [cross, can.money, list, network, stop, time]);
  const sortCol = cols.find((c) => SORT_OF[c.key as ColKey]?.key === (sort?.key ?? s0.sort))?.key; const views = list === 'mine' ? MY_VIEWS : VIEWS; const viewN = (k: string) => data.views[k || (list === 'mine' ? 'now' : 'all')] ?? 0;
  const strip = cross ? STOPS.map((s) => ({ code: s.key as string, label: s.label })) : stop?.stages ?? [];
  const filters = p.q || p.doctor || p.payer || p.staff || p.speciality || p.stage || p.quiet || p.day; const from = data.page * data.size;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        <p className="text-grid text-slate-600">{list !== 'mine' && data.people !== data.total ? <><span data-keep-words>{data.people.toLocaleString('en-IN')}</span> <span>{data.people === 1 ? 'patient' : 'patients'}</span>, </> : null}<span data-keep-words>{data.total.toLocaleString('en-IN')}</span> {list !== 'mine' && data.people !== data.total ? <><span>steps</span> </> : null}<span>{list === 'mine' ? 'to do' : 'open'}</span>{data.late > 0 ? <>, <span className="font-medium text-red-700"><span data-keep-words>{data.late.toLocaleString('en-IN')}</span> <span>late</span></span></> : null}{data.value ? <>, <span>worth</span> <span data-keep-words>{formatRupeesShort(data.value)}</span></> : null}</p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {can.download ? <a href={`/api/queue/download?${base}${writeParams({ ...p, page: 0 }).replace('?', '&')}`} className={cx(btn(), 'hidden md:inline-flex')}><Download className="h-4 w-4" aria-hidden /><span>Excel</span></a> : null}
          {actions}
          {data.rows.some((r) => r.task) ? <button type="button" onClick={() => { setRun(true); show(data.rows.find((r) => r.task)?.id ?? null); }} className={btn('main')}><PlayCircle className="h-4 w-4" aria-hidden /><span>Start with the first</span></button> : null}
        </div>
      </div>
      {above}
      {data.here?.length && p.view !== 'here' ? (
        <div role="status" className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-grid"><p className="flex items-center gap-1.5 text-emerald-950"><MapPin className="h-4 w-4 text-emerald-700" aria-hidden /><b className="font-semibold">In the hospital now</b><span className="max-sm:hidden">Speak to them here, no need to call.</span></p>
          {data.here.slice(0, open ? 3 : 4).map((h) => <button key={h.id} type="button" aria-pressed={open === h.id} onClick={() => show(h.id)} className={cx('flex h-11 max-w-full items-center gap-1.5 rounded-md border bg-white px-2.5 text-left xl:h-8', open === h.id ? 'border-brand ring-1 ring-brand' : 'border-emerald-300 hover:border-brand')}><b className="truncate font-semibold" data-keep-words>{h.name}</b><span className="whitespace-nowrap text-xs text-slate-600"><HereWord h={h} /></span></button>)}
          {data.here.length > (open ? 3 : 4) ? <button type="button" onClick={() => change({ view: 'here' })} className={btn('quiet')}><span>Show all</span> <span data-keep-words>({data.here.length})</span></button> : null}</div>) : null}
      {(cross ? strip.filter((x) => data.stages[x.code]).length > 1 || p.stage : strip.length > 0) ? (
        <ol className="mt-3 flex gap-px overflow-x-auto rounded-lg border border-line bg-line">{strip.filter((s) => !cross || data.stages[s.code]).map((s) => {
          const z = data.stages[s.code] ?? { n: 0, late: 0, value: null, days: null }; const on = p.stage.split(',').includes(s.code);
          return <li key={s.code} className="min-w-[8.5rem] flex-1"><button type="button" aria-pressed={on} onClick={() => change({ stage: on ? '' : s.code })} className={cx('block h-full w-full px-3 py-2 text-left', on ? 'bg-teal-50 shadow-[inset_0_-2px_0_#0f766e]' : 'bg-white hover:bg-slate-50')}>
            <span className="flex items-baseline gap-2"><b className="text-num font-semibold leading-6 tracking-tight tabular-nums">{z.n.toLocaleString('en-IN')}</b><span className="min-w-0 truncate text-grid font-medium">{s.label}</span></span>
            <span className="flex gap-2 text-xs text-slate-500">{z.late > 0 ? <span className="font-medium text-red-700"><span>{z.late}</span> <span>late</span></span> : <span>{z.n > 0 ? 'on time' : 'none'}</span>}{can.money && z.value ? <span className="ml-auto tabular-nums" data-keep-words>{formatRupeesShort(z.value)}</span> : z.days !== null && z.n > 0 && !cross ? <span className="ml-auto tabular-nums"><span data-keep-words>{z.days}</span> <span>{z.days === 1 ? 'day' : 'days'}</span></span> : null}</span></button></li>;
        })}</ol>) : null}

      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open && 'xl:grid-cols-[minmax(0,1fr)_372px]')}>
        <Panel>
          <div className="flex items-center gap-1 border-b border-line px-2 text-grid"><div className="flex min-w-0 flex-1 items-center gap-1 overflow-x-auto" role="tablist" aria-label="Views">
            {views.filter((v) => v.always || viewN(v.key) > 0 || p.view === v.key).map((v) => { const on = p.view === v.key; return <button key={v.key} type="button" role="tab" aria-selected={on} onClick={() => change({ view: v.key })} className={cx('flex h-10 shrink-0 items-center gap-1.5 border-b-2 px-2', on ? 'border-brand font-semibold text-teal-900' : 'border-transparent text-slate-600 hover:text-slate-900')}><span>{v.label}</span><span className={cx('rounded px-1 text-xs tabular-nums', v.key === 'late' && viewN('late') > 0 ? 'bg-red-50 font-semibold text-red-700' : v.key === 'here' ? 'bg-emerald-100 font-semibold text-emerald-900' : 'bg-slate-100 text-slate-600')}>{viewN(v.key).toLocaleString('en-IN')}</span></button>; })}</div>
            <button type="button" onClick={() => void load(p)} className={cx(btn('quiet'), 'hidden shrink-0 text-xs text-slate-600 md:inline-flex')} title="Load again"><span className="sr-only">Load again</span><RotateCw className={cx('h-3.5 w-3.5', busy && 'animate-spin')} aria-hidden /><span className={cx('hidden tabular-nums', open ? '2xl:inline' : 'sm:inline')} data-keep-words suppressHydrationWarning>{clock(data.at)}</span></button>
            <button type="button" onClick={() => change({ sort: '', up: false })} aria-pressed={!sort} title="Who is in the hospital now, the risk of losing the patient, how late the step is, and what is at stake" className={cx('hidden h-7 shrink-0 items-center gap-1.5 rounded-md px-2 text-xs font-medium md:flex', !sort && s0.sort === 'ai' ? 'bg-ai-50 text-ai-800 ring-1 ring-inset ring-ai-200' : 'text-ai-700 hover:bg-ai-50')}><BrainCircuit className="h-3.5 w-3.5" aria-hidden /><span>{s0.sort === 'ai' ? 'AI order' : 'Usual order'}</span></button>
          </div>
          <div className="flex flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            <label className="flex h-10 w-full items-center gap-1.5 rounded-md border border-slate-300 px-2 text-grid focus-within:border-brand sm:w-52 md:h-8"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={text} onChange={(e) => setText(e.target.value)} placeholder="Name, mobile or ID" aria-label="Search in this list" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none md:text-grid" />{text ? <button type="button" aria-label="Clear the search" onClick={() => setText('')}><X className="h-3.5 w-3.5 text-slate-500" aria-hidden /></button> : null}</label>
            <Pick label="Doctor" value={p.doctor} rows={facets.current?.doctors} on={(doctor) => change({ doctor })} name={plain} />
            <Pick label="Who pays" value={p.payer} rows={facets.current?.payers} on={(payer) => change({ payer })} name={(_n, id) => PAYER[id] ?? id} words />
            <Pick label="Who has it" value={p.staff} rows={facets.current?.staff} on={(staff) => change({ staff })} name={plain} />
            <Pick label="Speciality" value={p.speciality} rows={facets.current?.specialities} on={(speciality) => change({ speciality })} words />
            {p.quiet ? <Off onOff={() => change({ quiet: '' })}><span>Nobody spoke to them for</span> <span data-keep-words>{p.quiet}</span> <span>days</span></Off> : null}
            {p.day ? <Off onOff={() => change({ day: '' })}><span>{({ today: 'Planned for today', tomorrow: 'Planned for tomorrow', week: 'Next 7 days', past: 'Date has passed' } as Record<string, string>)[p.day]}</span></Off> : null}
            {filters ? <button type="button" onClick={() => { setText(''); change({ ...NO_FILTER, view: p.view, sort: p.sort, up: p.up }); }} className={btn('quiet')}>Clear filters</button> : null}
          </div>
          {problem ? <p role="alert" className="border-b border-line bg-red-50 px-3 py-2 text-grid text-red-800">{problem}</p> : null}
          {given && picked.size === 0 ? <p role="status" className="flex items-center gap-1.5 border-b border-line bg-teal-50 px-3 py-1.5 text-grid text-teal-900"><b className="font-semibold" data-keep-words>{given.n}</b> <span>{given.n === 1 ? 'patient given to' : 'patients given to'}</span> <span data-keep-words>{given.who}</span><button type="button" onClick={() => setGiven(null)} aria-label="Close" className="ml-auto grid h-7 w-7 place-items-center rounded hover:bg-teal-100"><X className="h-3.5 w-3.5" aria-hidden /></button></p> : null}
          {picked.size > 0 ? <Bulk rows={data.rows.filter((r) => picked.has(r.id))} onDone={(n, who) => { setPicked(new Set()); setGiven({ n, who }); window.dispatchEvent(new Event('h1:changed')); void load(p, true); }} onClear={() => setPicked(new Set())} /> : null}
          {data.rows.length === 0 ? <div className="px-4 py-12 text-center"><p className="text-head font-semibold">{filters || p.view ? 'Nobody fits these filters.' : data.here?.length ? 'Nothing else is waiting for you.' : none}</p>{!filters && !p.view && stop ? <p className="mt-1 text-grid text-slate-600">{stop.from}</p> : null}{filters || p.view ? <button type="button" onClick={() => { setText(''); change({ ...NO_FILTER }); }} className={cx(btn(), 'mt-3')}>Show everyone</button> : (
            /* An empty list of one's own is a chance to help the desk, not the end of the road. */
            list === 'mine' && (viewN('desk') > 0 || viewN('later') > 0) ? <div className="mt-3 flex flex-wrap justify-center gap-2">
              {viewN('desk') > 0 ? <button type="button" onClick={() => change({ view: 'desk' })} className={btn('main', 'md')}><span>Help the desk</span> <span data-keep-words>({viewN('desk')})</span></button> : null}
              {viewN('later') > 0 ? <button type="button" onClick={() => change({ view: 'later' })} className={btn('plain', 'md')}><span>See what comes later</span> <span data-keep-words>({viewN('later')})</span></button> : null}
            </div> : start?.length ? <Starts of={start} /> : null)}</div> : (
            <div className={cx('transition-opacity', busy && 'opacity-60')}>
              <div className="hidden md:block"><Grid cols={open ? cols.filter((c) => (list === 'arrivals' ? c.key !== 'payer' : cross || cols.length < 7 || c.key !== 'where')) : cols} rows={data.rows} open={current?.id ?? null} onOpen={(id) => show(id === current?.id ? null : id)} picked={can.give ? picked : undefined} onPick={(ids, on) => setPicked((x) => { const n = new Set(x); ids.forEach((i) => (on ? n.add(i) : n.delete(i))); return n; })} sort={sortCol ? { key: sortCol, up: sort ? sort.up : s0.up } : undefined} onSort={(k) => { const o = SORT_OF[k as ColKey]; if (o) change({ sort: o.key, up: sort?.key === o.key ? !sort.up : o.up }); }} late={(r) => r.late} /></div>
              <ul className="divide-y divide-line md:hidden">{data.rows.map((r, i) => <Card key={`${r.id}.${r.task ?? i}`} r={r} now={time} work={cross} network={network} on={current?.id === r.id} onOpen={() => show(r.id)} />)}</ul>
            </div>)}
          {data.total > data.size ? <div className="flex items-center gap-3 border-t border-line px-3 py-2 text-xs text-slate-600"><span className="tabular-nums" data-keep-words>{(from + 1).toLocaleString('en-IN')}–{Math.min(from + data.size, data.total).toLocaleString('en-IN')} / {data.total.toLocaleString('en-IN')}</span><span className="ml-auto flex gap-1"><button type="button" disabled={data.page === 0 || busy} onClick={() => change({ page: data.page - 1 })} className={btn()}><ChevronLeft className="h-4 w-4" aria-hidden /><span>Back</span></button><button type="button" disabled={from + data.size >= data.total || busy} onClick={() => change({ page: data.page + 1 })} className={btn()}><span>Next</span><ChevronRight className="h-4 w-4" aria-hidden /></button></span></div> : null}
        </Panel>
        {open ? <Side key={current?.pid ?? who.current ?? open} id={open} rev={rev} row={current} run={run} onClose={() => { who.current = null; show(null); }} onSaved={saved} onOpen={show} onSkip={() => { const i = data.rows.findIndex((r) => r.id === current?.id); const n = data.rows.slice(i + 1).find((r) => r.task) ?? data.rows.find((r) => r.task && r.id !== current?.id); show(n?.id ?? null); }} /> : null}
      </div>
    </div>
  );
}

/** A filter with the number of patients behind each choice. */
function Pick({ label, value, rows, on, name, words }: { label: string; value: string; rows?: Facet[]; on: (v: string) => void; name?: (n: string | undefined, id: string) => string; words?: boolean }) {
  if (!rows || rows.length < 2) return null;
  return <select aria-label={label} value={value} onChange={(e) => on(e.target.value)} data-keep-words={words ? undefined : true} className={cx('hidden h-8 max-w-[8.4rem] rounded-md border py-0 pl-2 pr-7 text-grid sm:block', value ? 'border-brand bg-teal-50 font-medium text-teal-900' : 'border-slate-300 bg-white text-slate-700')}>
    <option value="" data-words>{label}</option>{rows.map((r) => <option key={r.id} value={r.id}>{(name ? name(r.name, r.id) : r.name) ?? r.id} ({r.n})</option>)}</select>;
}

/** A row of the list on a phone. In a list over all stops ("My work") it says what has to be done first, then what it is about; in the list of one stop, what it is about and the step. */
function Card({ r, now, work, network, on, onOpen }: { r: QueueRow; now: number; work: boolean; network: boolean; on: boolean; onOpen: () => void }) {
  const todo = work && r.task ? r.title ?? r.type : null;
  return (
    <li><button type="button" onClick={onOpen} aria-pressed={on} className={cx('flex w-full items-start gap-3 px-3 py-3 text-left', r.late ? 'shadow-[inset_3px_0_0_#dc2626]' : '', on && 'bg-teal-50')}>
      <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><b className="truncate text-name font-semibold" data-keep-words>{r.name ?? r.type}</b><span className="shrink-0 text-xs text-slate-500" data-keep-words>{sexAge(r.age, r.sex)}</span>{r.here ? <HereChip h={r.here} className="ml-auto shrink-0" /> : r.ticket ? <Chip className="ml-auto"><span data-keep-words>{r.ticket}</span></Chip> : null}</span>
        <span className={cx('block text-head', todo ? 'line-clamp-2 font-medium text-slate-900' : 'truncate text-slate-700')}>{todo ? <><WorkTitle title={todo} />{(r.steps ?? 1) > 1 ? <span className="ml-1.5 whitespace-nowrap text-xs font-semibold text-teal-800" data-keep-words>+{(r.steps ?? 1) - 1}</span> : null}</> : <><span>{plain(r.what ?? r.type)}</span>{network ? <span data-keep-words>, {place(r.centre)}</span> : null}</>}</span>
        <span className="mt-0.5 flex items-center gap-2 text-head"><span className="truncate text-slate-600">{todo ? <><span>{plain(r.what ?? stageLabel(r.stop, r.stage))}</span>{network ? <span data-keep-words>, {place(r.centre)}</span> : null}</> : stageLabel(r.stop, r.stage)}</span><span className="ml-auto shrink-0"><DueCell r={r} now={now} /></span></span></span>
      {r.risk >= 40 ? <span className={cx('mt-0.5 shrink-0 rounded px-1.5 py-0.5 text-xs font-semibold tabular-nums', riskTone(r.risk) === 'bad' ? 'bg-red-50 text-red-700' : 'bg-amber-50 text-amber-800')}>{r.risk}</span> : null}
    </button></li>
  );
}

/** What can be done with several patients at once: give their work to someone. */
function Bulk({ rows, onDone, onClear }: { rows: QueueRow[]; onDone: (n: number, who: string) => void; onClear: () => void }) {
  const [people, setPeople] = useState<{ id: string; name: string; n: number }[] | null>(null); const [busy, start] = useTransition(); const [say, setSay] = useState<string | null>(null);
  const tasks = rows.flatMap((r) => r.tasks ?? [r.task]).filter(Boolean) as string[]; const alone = rows.filter((r) => r.nobody && !r.task).map((r) => r.id); const n = tasks.length + alone.length;
  useEffect(() => { let on = true; setPeople(null); if (n > 0) void staffFor(tasks, alone).then((x) => { if (on) setPeople(x); }); return () => { on = false; }; // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tasks.join(), alone.join()]);
  return (
    <div className="flex flex-wrap items-center gap-2 border-b border-ai-100 bg-teal-50 px-3 py-1.5 text-grid"><b className="font-semibold tabular-nums">{rows.length} <span>chosen</span></b>
      {n === 0 ? <span className="text-slate-600">None of them has open work to give.</span> : people && people.length === 0 ? <span className="text-slate-600">Choose patients of one desk and one hospital.</span> : (
        <label className="flex items-center gap-1.5"><UserRoundPlus className="h-4 w-4 text-teal-800" aria-hidden /><span>Give to</span><select disabled={busy || !people} defaultValue="" data-keep-words onChange={(e) => { const who = e.target.value; if (!who) return; start(async () => { const r = await giveTasks(tasks, who, alone); if (r.error) setSay(r.error); else onDone(r.n ?? 0, plain(people?.find((x) => x.id === who)?.name ?? '')); }); }} className="h-8 rounded-md border border-slate-300 bg-white py-0 pl-2 pr-7 text-grid"><option value="" data-words>{busy ? 'Giving' : 'Pick a person'}</option>{people?.map((x) => <option key={x.id} value={x.id}>{plain(x.name)} ({x.n})</option>)}</select></label>)}
      {say ? <span role="alert" className="text-red-700">{say}</span> : null}
      <button type="button" onClick={onClear} className={cx(btn('quiet'), 'ml-auto')}>Clear</button></div>
  );
}
