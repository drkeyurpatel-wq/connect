'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { BrainCircuit, Check, MessageCircle, Power, SkipForward, UserRound, X } from 'lucide-react';
import { approveSteps, switchAgent } from '@/app/(staff)/ai-actions';
import Link from '@/components/shared/Link';
import { AGENTS, verbOf, type AgentKey, type DeskData, type DeskRow, type ModelUse } from '@/lib/ai';
import { formatRupees, formatRupeesShort } from '@/lib/format';
import { place, plain, sexAge, singular, stageLabel, stopOf } from '@/lib/line';
import { poll } from '@/lib/presence';
import { useBackCloses } from './live';
import { PreparedStep } from './Prepared';
import { btn, Chip, cx, Face, Panel, Risk, Why } from './ui';

/**
 * The AI desk: five agents that prepare the next step for every patient, and a person who decides. Steps that only move work inside the
 * hospital can be approved together; messages go out one after the other, because a person should read what a patient will read.
 */
export function AiDesk({ first, centre, hospital, model, use }: { first: DeskData; centre: string | null; hospital: string; /** A language model is connected. */ model: boolean; use: ModelUse | null }) {
  const [d, setD] = useState(first); const [agent, setAgent] = useState<AgentKey | ''>(''); const [rule, setRule] = useState(''); const [page, setPage] = useState(0); const [open, setOpen] = useState<string | null>(null); const [picked, setPicked] = useState(new Set<string>()); const [busy, setBusy] = useState(false); const [note, setNote] = useState<string | null>(null); const n = useRef(0);
  const load = useCallback(async (a: string, r: string, pg: number) => {
    const me = ++n.current; setBusy(true); const q = new URLSearchParams({ ...(centre ? { centre } : {}), ...(a ? { agent: a } : {}), ...(r ? { rule: r } : {}), page: String(pg) });
    try { const x = await poll(`/api/ai?${q}`); if (me !== n.current) return null; if (!x.ok) { setNote('The steps could not be loaded. Try again.'); return null; } const j = (await x.json()) as DeskData; setD(j); return j; } catch { setNote('No connection. Try again.'); return null; } finally { if (me === n.current) setBusy(false); }
  }, [centre]);
  useBackCloses(open ? 1 : 0, () => setOpen(null));
  const show = (a: AgentKey | '', r = '', pg = 0) => { setAgent(a); setRule(r); setPage(pg); setPicked(new Set()); setOpen(null); setNote(null); void load(a, r, pg); };
  const saved = async (id: string) => { const i = d.rows.findIndex((x) => x.id === id); const next = d.rows[i + 1]?.id ?? d.rows[i - 1]?.id ?? null; window.dispatchEvent(new Event('h1:changed')); const j = await load(agent, rule, page); setOpen(j ? (j.rows.some((x) => x.id === next) ? next : j.rows[0]?.id ?? null) : null); };
  useEffect(() => { const t = setInterval(() => { if (document.visibilityState === 'visible' && picked.size === 0) void load(agent, rule, page); }, 120_000); return () => clearInterval(t); }, [agent, rule, page, load, picked.size]);
  const inside = d.rows.filter((r) => r.kind !== 'message'); const chosen = d.rows.filter((r) => picked.has(r.id)); const cur = d.rows.find((r) => r.id === open) ?? null; const at = cur ? d.rows.indexOf(cur) : -1; const now = agent ? d.agents[agent] : null; const messages = d.rows.length > 0 && inside.length === 0;
  const approveAll = async () => { setBusy(true); setNote(null); const r = await approveSteps(chosen.map((x) => x.id)); setBusy(false); setPicked(new Set()); setNote(r.error ?? `${r.done} done${r.failed.length ? `, ${r.failed.length} could not be done: ${r.failed[0].error}` : ''}`); window.dispatchEvent(new Event('h1:changed')); void load(agent, rule, page); };
  const turn = async (a: AgentKey | 'ask' | 'draft', on: boolean) => { if (!centre) { setNote('Pick one hospital at the top first. An agent is switched on or off for a hospital.'); return; } setBusy(true); const r = await switchAgent(centre, a, on); setBusy(false); setNote(r.error ?? (!on ? 'Switched off for this hospital.' : a === 'ask' || a === 'draft' ? 'Switched on for this hospital.' : 'Switched on. New steps come within a quarter of an hour.')); void load(agent, rule, page); };

  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="flex items-center gap-2 text-xl font-semibold tracking-tight"><BrainCircuit className="h-5 w-5 text-ai-700" aria-hidden /><span>AI desk</span></h1>
        <p className="text-grid text-slate-600"><b className="font-semibold text-slate-900" data-keep-words>{d.all.toLocaleString('en-IN')}</b> <span>{d.all === 1 ? 'step ready for' : 'steps ready for'}</span> <b className="font-semibold text-slate-900" data-keep-words>{d.people.toLocaleString('en-IN')}</b> <span>{d.people === 1 ? 'patient' : 'patients'}</span>{d.value ? <>, <span data-keep-words>{formatRupeesShort(d.value)}</span> <span>of care</span></> : null}</p>
        <p className="ml-auto flex items-center gap-1.5 rounded-md bg-ai-50 px-2.5 py-1.5 text-xs font-medium text-ai-800"><span>The AI prepares. Nothing is sent or changed until you say yes.</span></p></div>

      <ul className="mt-3 flex gap-px overflow-x-auto rounded-lg border border-line bg-line">{AGENTS.filter((a) => d.manage || d.agents[a.key].n > 0 || d.agents[a.key].done > 0 || agent === a.key).map((a) => { const i = d.agents[a.key]; const on = agent === a.key; const off = centre ? i.off.includes(centre) : false; return (
        <li key={a.key} className="min-w-[11rem] flex-1"><button type="button" aria-pressed={on} onClick={() => show(on ? '' : a.key)} className={cx('flex h-full w-full flex-col px-3 py-2 text-left', on ? 'bg-ai-50 shadow-[inset_0_-2px_0_#1d4ed8]' : 'bg-white hover:bg-slate-50')}>
          <span className="flex items-baseline gap-2"><b className="text-num font-semibold tabular-nums">{i.n.toLocaleString('en-IN')}</b><span className="text-grid font-semibold">{a.label}</span>{off ? <Chip className="ml-auto"><span>Off</span></Chip> : null}</span>
          <span className="mt-0.5 hidden text-xs leading-snug text-slate-600 sm:block">{a.what}</span>
          <span className="mt-1 text-tiny text-slate-500">{i.done > 0 ? <><span>Last 7 days</span>: <span data-keep-words>{i.done}</span> <span>approved</span>, <span data-keep-words>{i.moved}</span> <span>moved on</span></> : <span>Nothing approved in the last 7 days</span>}</span></button></li>); })}</ul>

      {agent && now ? <div className="mt-3 flex flex-wrap items-center gap-1.5">{now.rules.map((r) => <button key={r.code} type="button" title={r.what} aria-pressed={rule === r.code} onClick={() => show(agent, rule === r.code ? '' : r.code)} className={cx('flex h-10 items-center gap-1.5 rounded-md border px-2.5 text-grid lg:h-8', rule === r.code ? 'border-ai-700 bg-ai-50 font-semibold text-ai-800' : 'border-line bg-white hover:border-ai-600')}><span>{r.name}</span><span className="text-xs tabular-nums text-slate-500">{r.n}</span></button>)}
        {d.manage ? <button type="button" disabled={busy} onClick={() => void turn(agent, centre ? now.off.includes(centre) : true)} className={cx(btn('quiet'), 'ml-auto')}><Power className="h-3.5 w-3.5" aria-hidden /><span>{centre && now.off.includes(centre) ? 'Switch on at' : 'Switch off at'}</span> {centre ? <span data-keep-words>{hospital}</span> : <span>one hospital</span>}</button> : null}</div> : null}
      {note ? <p role="status" className="mt-3 rounded-md border border-line bg-white px-3 py-2 text-grid">{note}</p> : null}

      <div className={cx('mt-3 grid items-start gap-3', cur && 'xl:grid-cols-[minmax(0,1fr)_392px]')}>
        <Panel>
          <div className="flex min-h-12 flex-wrap items-center gap-2 border-b border-line px-3 py-2">
            {chosen.length > 0 ? <><button type="button" disabled={busy} onClick={() => void approveAll()} className={btn('main')}><Check className="h-4 w-4" aria-hidden /><span>{busy ? 'Saving' : 'Approve'}</span> <span data-keep-words>{chosen.length}</span></button><button type="button" onClick={() => setPicked(new Set())} className={btn('quiet')}>Clear</button></>
              : <><button type="button" disabled={d.rows.length === 0} onClick={() => setOpen(d.rows[0]?.id ?? null)} className={btn('main')}><MessageCircle className="h-4 w-4" aria-hidden /><span>{messages ? 'Send one after the other' : 'Start with the first'}</span></button>{inside.length > 1 ? <button type="button" onClick={() => setPicked(new Set(inside.map((r) => r.id)))} className={btn()}><span>Pick all without a message</span> <span data-keep-words>({inside.length})</span></button> : null}</>}
            <span className="ml-auto text-xs text-slate-500" data-keep-words>{d.total > 0 ? `${d.page * d.size + 1}–${Math.min(d.total, (d.page + 1) * d.size)} / ${d.total.toLocaleString('en-IN')}` : ''}</span>
            {d.total > d.size ? <span className="flex gap-1"><button type="button" disabled={page === 0 || busy} onClick={() => show(agent, rule, page - 1)} className={btn()}>Back</button><button type="button" disabled={(page + 1) * d.size >= d.total || busy} onClick={() => show(agent, rule, page + 1)} className={btn()}>Next</button></span> : null}
          </div>
          {d.rows.length === 0 ? <div className="px-4 py-14 text-center"><p className="text-head font-semibold">Nothing is waiting for you.</p><p className="mt-1 text-grid text-slate-600">The agents look at every open patient four times an hour.</p></div> : (
            <ul className={cx('divide-y divide-line', busy && 'opacity-70')}>{d.rows.map((r) => <Row key={r.id} r={r} on={open === r.id} picked={picked.has(r.id)} network={!centre} narrow={Boolean(cur)} onOpen={() => setOpen(open === r.id ? null : r.id)} onPick={() => setPicked((p) => { const x = new Set(p); if (x.has(r.id)) x.delete(r.id); else x.add(r.id); return x; })} />)}</ul>)}
        </Panel>
        {cur ? (
          <aside aria-label={cur.pname ?? cur.name} className="fixed inset-0 z-40 overflow-y-auto bg-white xl:sticky xl:inset-auto xl:top-[calc(68px+var(--alerts,0px))] xl:z-10 xl:max-h-[calc(100dvh-84px-var(--alerts,0px))] xl:rounded-lg xl:border xl:border-ai-200">
            <div className="flex items-start gap-3 border-b border-line p-3"><Face name={cur.pname ?? '?'} size="lg" /><div className="min-w-0 flex-1"><h2 className="text-name font-semibold leading-tight" data-keep-words>{cur.pname}</h2><p className="text-xs text-slate-600" data-keep-words>{[sexAge(cur.age, cur.sex), cur.h1, place(cur.centre)].filter(Boolean).join(', ')}</p></div><button type="button" onClick={() => setOpen(null)} aria-label="Close" className="grid h-10 w-10 shrink-0 place-items-center rounded-md text-slate-500 hover:bg-slate-100 xl:h-7 xl:w-7"><X className="h-4 w-4" aria-hidden /></button></div>
            <div className="border-b border-line px-3 py-2.5"><p className="text-head font-semibold">{plain(cur.what ?? cur.name)}</p><p className="text-xs text-slate-600"><span data-keep-words>{[plain(cur.doctor), cur.value ? formatRupeesShort(cur.value) : null].filter(Boolean).join(', ')}</span></p><p className="mt-1 flex items-center gap-2 text-xs"><span className="font-medium">{stopOf(cur.stop)?.label}</span><span className="text-slate-600">{stageLabel(cur.stop, cur.stage)}</span><span className="ml-auto"><Risk v={cur.risk} wide /></span></p></div>
            <div className="p-3"><PreparedStep key={cur.id} s={cur} person={cur.pid} phone={cur.phone ?? null} onDone={() => void saved(cur.id)} plainBox /></div>
            <div className="flex gap-1.5 border-t border-line p-3">{cur.pid ? <Link href={`/people/${cur.pid}?open=${cur.line}`} className={cx(btn('plain', 'md'), 'flex-1')}><UserRound className="h-4 w-4" aria-hidden /><span>Open the chart</span></Link> : null}<button type="button" disabled={at < 0 || at >= d.rows.length - 1} onClick={() => setOpen(d.rows[at + 1]?.id ?? null)} className={cx(btn('plain', 'md'), 'flex-1')}><SkipForward className="h-4 w-4" aria-hidden /><span>Next one</span></button></div>
          </aside>) : null}
      </div>
      {d.manage && d.model ? <ModelLine on={model} use={use} m={d.model} centre={centre} hospital={hospital} busy={busy} turn={turn} /> : null}
    </div>
  );
}

/** For managers: whether a language model is connected, what it does, and the switches of one hospital. */
function ModelLine({ on, use, m, centre, hospital, busy, turn }: { on: boolean; use: ModelUse | null; m: NonNullable<DeskData['model']>; centre: string | null; hospital: string; busy: boolean; turn: (use: 'ask' | 'draft', on: boolean) => Promise<void> }) {
  const uses: ['ask' | 'draft', string][] = [['ask', 'Questions'], ['draft', 'Wording of messages']];
  return (
    <section className="mt-3 rounded-lg border border-line bg-white p-3">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h2 className="flex items-center gap-1.5 text-head font-semibold"><BrainCircuit className="h-4 w-4 text-ai-700" aria-hidden /><span>Language model</span></h2>
        <Chip><span>{on ? 'Connected' : 'Not connected yet'}</span></Chip>
        {on ? <span className="text-xs text-slate-600"><span>Asked in the last 7 days</span>: <span data-keep-words>{m.n.toLocaleString('en-IN')}</span></span> : null}
        {on && centre ? <span className="ml-auto flex flex-wrap gap-1.5">{uses.map(([k, label]) => { const off = m.off.some((x) => x.centre === centre && x.use === k); return <button key={k} type="button" disabled={busy} aria-pressed={!off} onClick={() => void turn(k, off)} className={btn('quiet')}><Power className="h-3.5 w-3.5" aria-hidden /><span>{label}</span>: <span>{off ? 'off' : 'on'}</span></button>; })}</span> : null}
      </div>
      <p className="mt-1 max-w-prose text-xs leading-relaxed text-slate-600">{on ? 'It reads questions the app does not understand by itself, offers other wordings for messages and texts for advertisements. Names, numbers and dates of patients never leave our server, and every text is kept in the log.' : 'The steps on this page come from the app’s own rules and your own data. With a language model staff can also ask in longer sentences, in Gujarati or Hindi, and get help with the wording of messages.'}</p>
      {on && use ? <p className={cx('mt-1 text-xs', use.limit !== null && use.paise >= use.limit ? 'font-semibold text-red-700' : 'text-slate-600')}><span>This month, all hospitals</span>: <span data-keep-words>{formatRupees(use.paise)}{use.limit !== null ? ` of ${formatRupees(use.limit)}` : ''}</span>. {use.limit !== null && use.paise >= use.limit ? <span>The budget is used up: it is not asked any more this month. </span> : null}<Link href="/settings/ai-budget" className="font-medium text-brand hover:underline">Change the budget</Link></p> : null}
      {on && !centre ? <p className="mt-1 text-xs text-slate-600">Pick one hospital at the top to switch it off there.</p> : on && centre ? <p className="mt-1 text-xs text-slate-600"><span>The switches count for</span> <span data-keep-words>{hospital}</span>.</p> : null}
    </section>
  );
}

function Row({ r, on, picked, network, narrow, onOpen, onPick }: { r: DeskRow; on: boolean; picked: boolean; network: boolean; narrow: boolean; onOpen: () => void; onPick: () => void }) {
  const { verb, fact } = verbOf(r); const msg = r.kind === 'message'; const words = r.en ?? r.body ?? null;
  return (
    <li className={cx('flex items-center gap-3 px-3 py-1.5', on ? 'bg-ai-50 shadow-[inset_3px_0_0_#1d4ed8]' : 'hover:bg-slate-50')}>
      {msg ? <MessageCircle className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden /> : <input type="checkbox" checked={picked} onChange={onPick} aria-label={`${r.pname ?? ''}, ${r.name}`} className="h-4 w-4 shrink-0 accent-teal-700" />}
      <button type="button" onClick={onOpen} aria-pressed={on} className={cx('grid grid-cols-1 min-w-0 flex-1 items-center gap-x-4 gap-y-1 text-left sm:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]', narrow ? 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)_52px_68px]' : 'lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,1.7fr)_52px_68px]')}>
        <span className="min-w-0"><span className="block truncate text-grid font-semibold" data-keep-words>{r.pname} <span className="text-tiny font-normal text-slate-500">{sexAge(r.age, r.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{[r.what, network ? place(r.centre) : null].filter(Boolean).join(', ')}</span></span>
        <span className="min-w-0"><span className="block truncate text-grid"><span className="font-medium">{msg ? r.name : verb}</span>{msg ? null : <span className="font-medium" data-keep-words> {fact}</span>}</span><span className="block truncate text-xs text-slate-600"><Why>{singular(r.why)}</Why></span></span>
        {narrow ? null : <span className="hidden min-w-0 lg:block">{words ? <span className="line-clamp-2 border-l-2 border-ai-200 pl-2 text-xs leading-snug text-slate-700" data-keep-words>{words}</span> : <span className="block truncate text-xs text-slate-600" data-keep-words>{plain(r.doctor)}</span>}</span>}
        <span className="hidden lg:block"><Risk v={r.risk} /></span><span className="hidden text-right text-xs tabular-nums text-slate-700 lg:block" data-keep-words>{r.value ? formatRupeesShort(r.value) : ''}</span>
      </button>
    </li>
  );
}
