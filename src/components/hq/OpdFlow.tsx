'use client';

import { useMemo, useState } from 'react';
import { ListChecks, MessagesSquare, MonitorPlay, Search, Stethoscope, UserRoundPlus, UserX } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, dayMonth } from '@/lib/due';
import { place, plain, sexAge } from '@/lib/line';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { StepForm } from './StepBox';
import { btn, Chip, cx, Panel, PanelHead } from './ui';

type Visit = { id: string; pid: string; token: number; name: string; age?: number; sex?: string; s: 'waiting' | 'vitals_done' | 'in_consult' | 'consult_done'; at: string; pr?: number; plan?: number; blank?: boolean; /** Another desk wants to speak to the patient before the patient leaves. */ call?: boolean; /** Called and not there, since when. */ away?: string };
type Unseen = { id: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; token: number; doctor: string | null; at: string; waited: number | null; centre: string; booked: string | null; state: 'booked' | 'call' | 'came' | 'no' };
type Doc = { id: string; name: string; speciality: string | null; room?: string | null; centre_id: string; centre: string; visits: Visit[]; gone: number; to_come: number; missed: number; next: string | null; each: number | null };
type Due = { id: string; pid: string; name: string; h1: string; age: number | null; sex: string | null; at: string; doctor: string | null; type: string | null; video: boolean; confirmed: boolean; late: boolean; centre: string };
export type OpdData = { at: string; /** Minutes a patient may wait for the doctor. */ goal: number | null; numbers: { waiting: number; with_doctor: number; leaving: number; seen: number; gone: number; unseen: number; to_come: number; late_to_come: number; wait: number | null; longest: number | null }; doctors: Doc[]; expected: Due[]; /** Went home without having seen the doctor. */ unseen: Unseen[]; can: { manage: boolean; own: boolean } };

const mins = (iso: string, now: number) => Math.max(0, Math.round((now - Date.parse(iso)) / 60_000));
const short = (name: string) => { const p = plain(name).split(/\s+/); return p.length > 1 ? `${p[0][0]}. ${p[p.length - 1]}` : p[0]; };
/** A patient as a chip: the token, the name, and how long they have been where they are. */
function Token({ v, now, on, onOpen, soon = 20, late = 45 }: { v: Visit; now: number; on: boolean; onOpen: (id: string) => void; soon?: number; late?: number }) {
  const m = mins(v.at, now); const wait = v.s === 'waiting' || v.s === 'vitals_done'; const bad = (wait && m >= late) || v.blank; const warn = (wait && m >= soon) || Boolean(v.plan); const time = wait || v.s === 'in_consult' || m >= 60;
  return (
    <button type="button" onClick={() => onOpen(`opd:${v.id}`)} aria-pressed={on} title={`${v.name}, ${sexAge(v.age, v.sex)}${v.away ? '. Called, and not there' : ''}${v.call ? '. Another desk wants to speak to this patient' : ''}`} className={cx('flex h-9 max-w-[11.5rem] items-center gap-1.5 rounded-md border pl-1 pr-2 text-left lg:h-8', on ? 'border-brand bg-teal-50 ring-1 ring-brand' : v.away ? 'border-dashed border-slate-400 bg-slate-50 hover:border-brand' : bad ? 'border-red-300 bg-red-50 hover:border-red-600' : warn ? 'border-amber-300 bg-amber-50 hover:border-amber-600' : 'border-line bg-white hover:border-brand')}>
      <span className={cx('grid h-6 min-w-[24px] place-items-center rounded px-1 text-xs font-bold tabular-nums', v.pr ? 'bg-brand text-white' : 'bg-slate-100 text-slate-900')} data-keep-words>{v.token}</span><span className="min-w-0 truncate text-xs font-medium" data-keep-words>{v.s === 'in_consult' ? v.name : short(v.name)}</span>{v.away ? <><UserX className="h-3.5 w-3.5 shrink-0 text-amber-800" aria-hidden /><span className="sr-only">Called, and not there</span></> : null}{v.call ? <><MessagesSquare className="h-3.5 w-3.5 shrink-0 text-teal-800" aria-hidden /><span className="sr-only">Another desk wants to speak to this patient</span></> : null}{time ? <span className={cx('shrink-0 text-tiny tabular-nums', bad ? 'font-semibold text-red-700' : warn ? 'font-semibold text-amber-800' : 'text-slate-500')}>{m < 100 ? `${m}m` : `${Math.round(m / 60)}h`}</span> : null}</button>
  );
}

/** The name of a column, for phones where the columns stand under each other. */
const Tag = ({ children }: { children: string }) => <span className="w-full text-tiny font-medium text-slate-500 lg:hidden">{children}</span>;
const COLS = 'lg:grid-cols-[170px_166px_minmax(0,1.1fr)_minmax(0,1fr)]';
function DocName({ x, network }: { x: Doc; network: boolean }) {
  return <span className="block min-w-0"><span className="block truncate text-grid font-semibold" data-keep-words>{plain(x.name)}</span><span className="block truncate text-xs text-slate-500"><span>{x.speciality}</span>{x.room ? <>, <span>room</span> <span data-keep-words>{x.room}</span></> : null}{network ? <span data-keep-words>, {place(x.centre)}</span> : null}</span><span className="block truncate text-tiny text-slate-500"><b className="font-semibold text-slate-800" data-keep-words>{x.to_come}</b> <span>to come</span>{x.next ? <>, <span>next</span> <span data-keep-words>{clock(x.next)}</span></> : null}</span></span>;
}

/** The OPD as it flows: a row for every doctor, from the patients still to come to those who have left. */
export function OpdFlow({ first, centre, open: openAt, canList }: { first: OpdData; centre: string | null; open: string | null; canList: boolean }) {
  const { data: d, load, stale } = useLive<OpdData>(`/api/board?what=opd${centre ? `&centre=${centre}` : ''}`, first, 20); const now = useNow(d.at); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0); const [q, setQ] = useState(''); const [tab, setTab] = useState<'here' | 'come'>('here'); const n = d.numbers; const goal = d.goal ?? 25; const network = !centre && new Set(d.doctors.map((x) => x.centre_id)).size > 1; const low = q.trim().toLowerCase();
  const docs = useMemo(() => (low ? d.doctors.filter((x) => `${x.name} ${x.speciality ?? ''} ${x.visits.map((v) => `${v.name} ${v.token}`).join(' ')}`.toLowerCase().includes(low)) : d.doctors), [d.doctors, low]); const due = useMemo(() => d.expected.filter((x) => !low || `${x.name} ${x.doctor ?? ''} ${x.h1}`.toLowerCase().includes(low)), [d.expected, low]);
  const busy = docs.filter((x) => x.visits.length > 0); const idle = docs.filter((x) => x.visits.length === 0);
  const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((n) => n + 1); void load(); }; const pick = (id: string) => setOpen(open === id ? null : id);
  const strip: [string, number | string, string?][] = [['Still to come', n.to_come, n.late_to_come ? `${n.late_to_come} late` : undefined], ['Waiting', n.waiting, n.longest ? `longest ${n.longest} min` : undefined], ['With a doctor', n.with_doctor], ['Before leaving', n.leaving], ['Gone home', n.gone, n.unseen ? `${n.unseen} not seen` : undefined], ['Usual wait', n.wait === null ? '–' : `${n.wait} min`, `target ${goal} min`]];
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">OPD now</h1><p className="text-grid text-slate-600"><span data-keep-words>{d.doctors.length}</span> <span>{d.doctors.length === 1 ? 'doctor' : 'doctors'}</span>, <span data-keep-words>{n.seen}</span> <span>{n.seen === 1 ? 'patient seen' : 'patients seen'}</span>{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        <div className="ml-auto flex flex-wrap gap-2">{centre ? <Link href={`/opd/wall?centre=${centre}`} className={cx(btn('quiet'), 'hidden lg:inline-flex')}><MonitorPlay className="h-4 w-4" aria-hidden /><span>Wall screen</span></Link> : null}{canList ? <Link href="/opd?list=1" className={btn()}><ListChecks className="h-4 w-4" aria-hidden /><span>As a list</span></Link> : null}{d.can.manage ? <Link href="/opd/walk-in" className={btn('main')}><UserRoundPlus className="h-4 w-4" aria-hidden /><span>Check in a patient</span></Link> : null}</div></div>
      <ul className="mt-3 grid grid-cols-3 gap-px overflow-hidden rounded-lg border border-line bg-line sm:grid-cols-6">{strip.map(([l, v, s]) => <li key={l} className="bg-white px-3 py-1.5"><b className="block text-num font-semibold tabular-nums" data-keep-words>{v}</b><span className="block truncate text-xs text-slate-600">{l}</span><span className={cx('block truncate text-tiny', s && /late|not seen|longest [4-9]\d|longest \d{3}/.test(s) ? 'font-medium text-red-700' : 'text-slate-500')}>{s ?? '\u00a0'}</span></li>)}</ul>

      <div className="mt-3 grid grid-cols-2 gap-1 rounded-lg border border-line bg-white p-1 xl:hidden" role="tablist">{([['here', 'Here now', n.waiting + n.with_doctor + n.leaving], ['come', 'Still to come', n.to_come]] as const).map(([k, l, v]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cx('flex h-10 items-center justify-center gap-1.5 rounded-md text-head', tab === k ? 'bg-brand font-semibold text-white' : 'text-slate-700')}><span>{l}</span><span className="tabular-nums" data-keep-words>{v}</span></button>)}</div>
      <div className={cx('mt-3 grid grid-cols-1 items-start gap-3', open ? 'xl:grid-cols-[minmax(0,1fr)_372px]' : 'xl:grid-cols-[minmax(0,1fr)_312px]')}>
        <Panel className={cx(tab === 'come' && 'max-xl:hidden')}>
          <div className="flex items-center gap-3 border-b border-line px-3 py-2"><label className="flex h-10 w-full items-center gap-1.5 rounded-md border border-slate-300 px-2 focus-within:border-brand sm:w-64 lg:h-8"><Search className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Patient, token or doctor" aria-label="Patient, token or doctor" className="h-full min-w-0 flex-1 border-0 bg-transparent p-0 text-base shadow-none outline-none focus:!shadow-none lg:text-grid" /></label><span className="hidden text-xs text-slate-500 md:block">The number is the token. Amber waits over 20 minutes, red over 45.</span></div>
          <div className={cx('hidden border-b border-line bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600 lg:grid lg:gap-3', COLS)}><span>Doctor</span><span>In the room</span><span>Waiting</span><span>Before leaving</span></div>
          {docs.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">{low ? 'Nobody fits.' : 'No doctor has patients today.'}</p> : <ul className="divide-y divide-line">{busy.map((x) => {
            const inn = x.visits.filter((v) => v.s === 'in_consult'); const wait = x.visits.filter((v) => v.s === 'waiting' || v.s === 'vitals_done'); const leave = x.visits.filter((v) => v.s === 'consult_done');
            return (
              <li key={x.id + x.centre_id} className={cx('grid gap-2 px-3 py-2 lg:items-center lg:gap-3', COLS)}>
                <DocName x={x} network={network} />
                <span className={cx('flex flex-wrap items-center gap-1.5', inn.length === 0 && 'max-lg:hidden')}><Tag>In the room</Tag>{inn.length > 0 ? inn.map((v) => <Token key={v.id} v={v} now={now} soon={goal * 0.8} late={goal * 1.8} on={open === `opd:${v.id}`} onOpen={pick} />) : wait.length > 0 ? <Chip tone="warn"><span>Room is free</span></Chip> : <span className="text-xs text-slate-500">Free</span>}</span>
                <span className={cx('flex flex-wrap items-center gap-1.5', wait.length === 0 && 'max-lg:hidden')}><Tag>Waiting</Tag>{wait.length > 0 ? wait.map((v) => <Token key={v.id} v={v} now={now} soon={goal * 0.8} late={goal * 1.8} on={open === `opd:${v.id}`} onOpen={pick} />) : <span className="text-xs text-slate-500">Nobody</span>}</span>
                <span className={cx('flex flex-wrap items-center gap-1.5', leave.length === 0 && 'max-lg:hidden')}><Tag>Before leaving</Tag>{leave.map((v) => <Token key={v.id} v={v} now={now} soon={goal * 0.8} late={goal * 1.8} on={open === `opd:${v.id}`} onOpen={pick} />)}</span>
              </li>);
          })}</ul>}
          {idle.length > 0 ? <div className="border-t border-line"><p className="bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-600">No patient here now</p><ul className="cells grid sm:grid-cols-2 xl:grid-cols-3">{idle.map((x) => <li key={x.id + x.centre_id} className="bg-white px-3 py-1.5"><DocName x={x} network={network} /></li>)}</ul></div> : null}
        </Panel>
        {open ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={() => saved()} onSkip={() => setOpen(null)} onOpen={setOpen} /> : (
          <div className={cx('space-y-3', tab === 'here' && 'max-xl:hidden')}><Panel><PanelHead title="Still to come" note={<span data-keep-words>{due.length}</span>} />
            {due.length === 0 ? <p className="px-3 py-6 text-center text-grid text-slate-600">Nobody else is expected today.</p> : <ul className="max-h-[70vh] divide-y divide-line overflow-y-auto">{due.slice(0, 120).map((a) => (
              <li key={a.id} className={cx('flex items-center gap-2 px-3 py-1.5', a.late && 'shadow-[inset_3px_0_0_#d97706]')}><button type="button" onClick={() => pick(`appointment:${a.id}`)} className="flex min-w-0 flex-1 items-center gap-2.5 text-left"><span className={cx('w-[58px] shrink-0 text-xs tabular-nums', a.late ? 'font-semibold text-amber-800' : 'text-slate-600')} data-keep-words>{clock(a.at)}</span><span className="min-w-0"><span className="block truncate text-grid font-semibold" data-keep-words>{a.name} <span className="text-tiny font-normal text-slate-500">{sexAge(a.age, a.sex)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{plain(a.doctor)}{network ? `, ${place(a.centre)}` : ''}</span></span></button>
                {a.video ? <Chip tone="none"><Stethoscope className="h-3 w-3" aria-hidden /><span>Video</span></Chip> : d.can.manage ? <StepForm what="check_in" id={a.id} fields={{}} onDone={saved} quiet>Check in</StepForm> : a.confirmed ? <span className="text-xs text-teal-800">Confirmed</span> : null}</li>))}</ul>}</Panel>
            {d.unseen.length > 0 ? <Panel><PanelHead title="Left without being seen" note={<span data-keep-words>{d.unseen.length}</span>} /><ul className="divide-y divide-line">{d.unseen.map((u) => (
              <li key={u.id}><Link href={`/people/${u.pid}`} className="flex items-start gap-2.5 px-3 py-1.5 hover:bg-slate-50"><span className="w-[58px] shrink-0 pt-px text-xs tabular-nums text-slate-600" data-keep-words>{clock(u.at)}</span><span className="min-w-0 flex-1"><span className="block truncate text-grid font-semibold" data-keep-words>{u.name} <span className="text-tiny font-normal text-slate-500">{sexAge(u.age, u.sex)}</span></span><span className="block truncate text-xs text-slate-600"><span data-keep-words>{plain(u.doctor)}{network ? `, ${place(u.centre)}` : ''}</span>{u.waited ? <>, <span>waited</span> <span data-keep-words>{u.waited} min</span></> : null}</span></span>
                {u.state === 'booked' ? <Chip tone="good"><span>Comes</span> {u.booked ? <span data-keep-words>{dayMonth(u.booked)}</span> : null}</Chip> : u.state === 'call' ? <Chip tone="warn"><span>To call</span></Chip> : u.state === 'came' ? <Chip tone="good"><span>Came back</span></Chip> : <Chip><span>Does not come</span></Chip>}</Link></li>))}</ul></Panel> : null}</div>)}
      </div>
    </div>
  );
}
