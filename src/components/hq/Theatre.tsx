'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { ChevronLeft, ChevronRight, Plus } from 'lucide-react';
import Link from '@/components/shared/Link';
import { clock, dayMonth, daysFrom, dayWord } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { OT_STATUS } from '@/lib/ot';
import { useLive, useNow, useOpen } from './live';
import { Side } from './Side';
import { btn, cx, Panel, PanelHead } from './ui';

export type Op = { id: string; from: string; to: string; slot: string; status: string; doctor: string | null; emergency: boolean; late: boolean; over: boolean; /** A colleague's patient: the time is taken, nothing more is told. */ hidden?: true; pid?: string; name?: string | null; age?: number | null; sex?: string | null; what?: string; bed?: string | null; implant?: boolean | null; ready?: number | null };
export type Room = { id: string; name: string; kind: string; centre_id: string; centre: string; use: number | null; ops: Op[] };
type Keep = { id: string; name: string; what: string | null; doctor: string | null; planned_on: string; bed: string | null; urgency: string };
export type TheatreData = { at: string; day: string; today: string; rooms: Room[]; days: { day: string; n: number }[]; numbers: { total: number; done: number; running: number; late: number; not_ready: number }; to_book: Keep[]; can: boolean };

export const hourOf = (iso: string, day: string) => (Date.parse(iso) - Date.parse(`${day}T00:00:00+05:30`)) / 3_600_000;
export const hour = (h: number) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'am' : 'pm'}`;
const NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']; export const dayName = (d: string) => { const n = daysFrom(d); return n === 0 ? 'Today' : n === 1 ? 'Tomorrow' : `${NAMES[new Date(`${d}T00:00:00Z`).getUTCDay()]} ${dayMonth(d)}`; };
export const LOOK = {
  out: 'border-slate-300 bg-slate-100 text-slate-500 hover:border-slate-500', going: 'border-teal-800 bg-brand text-white hover:bg-teal-800', over: 'border-red-800 bg-red-600 text-white hover:bg-red-700', sent: 'border-teal-600 bg-teal-50 text-teal-950 hover:bg-teal-100', booked: 'border-slate-300 bg-white text-slate-800 hover:border-brand', bad: 'border-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100', late: 'border-red-600 bg-red-50 text-red-900 hover:bg-red-100',
};
/** The state of an operation as a colour, and as words for the second line. */
export function stateOf(o: Op & { moved?: boolean }): { look: keyof typeof LOOK; note: string; was?: string } {
  if (o.status === 'out') return { look: 'out', note: 'Done' };
  if (['in_ot', 'anaesthesia', 'started', 'ended'].includes(o.status)) return { look: o.over ? 'over' : 'going', note: o.over ? 'Over its time' : OT_STATUS[o.status] };
  if (o.late) return { look: 'late', note: 'Late, was', was: clock(o.slot) };
  if (o.moved) return { look: 'bad', note: 'Will start late, was', was: clock(o.slot) };
  if (o.status === 'sent_for') return { look: 'sent', note: 'Sent for' };
  if (o.hidden) return { look: 'booked', note: 'Booked' };
  if (o.implant === false) return { look: 'bad', note: 'Implant not here' };
  if (o.ready != null && o.ready < 100) return { look: 'bad', note: `Papers ${o.ready}%` };
  return { look: 'booked', note: o.bed ?? 'Not admitted yet' };
}

/** Puts every operation where it will really happen: after the one before it, and never in the past. This is what makes a late first case show up all day long. */
export function planned(ops: Op[], now: number | null): (Op & { moved?: boolean })[] {
  const today = now !== null; let free = now ?? 0; const out: (Op & { moved?: boolean })[] = [];
  for (const o of ops.filter((x) => x.status !== 'booked' && x.status !== 'sent_for')) { out.push(o); if (o.status !== 'out') free = Math.max(free, Date.parse(o.to)); }
  for (const o of ops.filter((x) => x.status === 'booked' || x.status === 'sent_for').sort((a, b) => a.slot.localeCompare(b.slot))) {
    const start = today ? Math.max(Date.parse(o.from), free) : Date.parse(o.from); const end = start + Date.parse(o.to) - Date.parse(o.from); free = end;
    out.push({ ...o, from: new Date(start).toISOString(), to: new Date(end).toISOString(), moved: start - Date.parse(o.from) > 15 * 60_000 });
  }
  return out;
}

/** The day in every theatre: one row a room, one block an operation, and the red line is now. Pressing a block opens the patient beside it. */
export function TheatreBoard({ first, centre, open: openAt }: { first: TheatreData; centre: string | null; open: string | null }) {
  const router = useRouter(); const { data: d, load, stale } = useLive<TheatreData>(`/api/board?what=theatre&day=${first.day}${centre ? `&centre=${centre}` : ''}`, first, 20); const [open, setOpen] = useOpen(openAt); const [rev, setRev] = useState(0);
  const clockNow = useNow(d.at); const network = !centre && new Set(d.rooms.map((r) => r.centre_id)).size > 1; const today = d.day === d.today; const rooms = d.rooms.map((r) => ({ ...r, ops: planned(r.ops, today ? clockNow : null) })); const ops = rooms.flatMap((r) => r.ops); const now = today ? hourOf(new Date(clockNow).toISOString(), d.day) : null;
  const from = Math.max(0, Math.floor(Math.min(8, ...ops.map((o) => hourOf(o.from, d.day))))); const to = Math.min(28, Math.ceil(Math.max(20, ...ops.map((o) => hourOf(o.to, d.day))))); const x = (h: number) => ((h - from) / (to - from)) * 100; const hours = Array.from({ length: to - from }, (_, i) => from + i);
  const go = (day: string) => router.push(`/ot?date=${day}`); const plus = (n: number) => new Date(Date.parse(`${d.day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10); const saved = () => { window.dispatchEvent(new Event('h1:changed')); setRev((n) => n + 1); void load(); };
  const groups = Array.from(new Map(d.rooms.map((r) => [r.centre_id, r.centre])).entries());
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2"><h1 className="text-xl font-semibold tracking-tight">Theatre</h1>
        <p className="text-grid text-slate-600"><span data-keep-words>{d.numbers.total}</span> <span>operations</span>, <span data-keep-words>{d.numbers.done}</span> <span>done</span>, <span data-keep-words>{d.numbers.running}</span> <span>under way</span>{d.numbers.late ? <>, <span className="font-medium text-red-700"><span data-keep-words>{d.numbers.late}</span> <span>late</span></span></> : null}{stale ? <span className="ml-2 font-medium text-amber-800">No connection. The board may be old.</span> : null}</p>
        <div className="ml-auto flex flex-wrap gap-2"><Link href="/ot?list=1" className={btn('quiet')}>As a list</Link>{d.can ? <Link href="/ot/new" className={btn('main')}><Plus className="h-4 w-4" aria-hidden /><span>Book an operation</span></Link> : null}</div></div>
      <div className="mt-3 flex items-center gap-1 overflow-x-auto"><button type="button" aria-label="The day before" onClick={() => go(plus(-1))} className={cx(btn(), 'px-1.5')}><ChevronLeft className="h-4 w-4" aria-hidden /></button>{d.days.map((x) => <button key={x.day} type="button" aria-pressed={x.day === d.day} onClick={() => go(x.day)} className={cx('flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-grid lg:h-8', x.day === d.day ? 'border-brand bg-teal-50 font-semibold text-teal-900' : 'border-line bg-white text-slate-700 hover:border-brand')}><span>{dayName(x.day)}</span><span className="text-xs tabular-nums text-slate-500">{x.n}</span></button>)}<button type="button" aria-label="The day after" onClick={() => go(plus(1))} className={cx(btn(), 'px-1.5')}><ChevronRight className="h-4 w-4" aria-hidden /></button></div>

      <div className={cx('mt-3 grid items-start gap-3', open && 'xl:grid-cols-[minmax(0,1fr)_372px]')}>
        <Panel>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-2 text-xs text-slate-600">{([['Booked', 'border-slate-300 bg-white'], ['Sent for', 'border-teal-600 bg-teal-50'], ['In theatre', 'border-teal-800 bg-brand'], ['Something is missing', 'border-amber-500 bg-amber-50'], ['Late', 'border-red-600 bg-red-50'], ['Over its time', 'border-red-800 bg-red-600'], ['Done', 'border-slate-300 bg-slate-100']] as const).map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><span className={cx('h-3 w-4 rounded-sm border', c)} aria-hidden /><span>{k}</span></span>)}</div>
          {d.rooms.length === 0 ? <p className="px-4 py-12 text-center text-head font-semibold">No theatre is set up here yet. An admin adds them in Settings.</p> : (
            <>
              <div className="hidden overflow-x-auto md:block"><div className="min-w-[60rem]">
                <div className="flex border-b border-line text-tiny text-slate-500"><span className="w-[116px] shrink-0" /><div className="relative h-6 flex-1">{hours.map((h) => <span key={h} className="absolute top-1" style={{ left: `${x(h)}%` }}>{hour(h)}</span>)}</div></div>
                {groups.map(([gid, gname]) => (
                  <div key={gid}>{network ? <p className="border-b border-line bg-slate-50 px-3 py-1 text-xs font-semibold" data-keep-words>{place(gname)}</p> : null}
                    {rooms.filter((r) => r.centre_id === gid).map((r) => (
                      <div key={r.id} className="flex border-b border-line last:border-0">
                        <div className="flex w-[116px] shrink-0 flex-col justify-center border-r border-line px-2.5 py-1"><span className="truncate text-grid font-semibold" data-keep-words>{r.name}</span>{r.ops.length > 0 ? <span className={cx('text-tiny', hourOf(r.ops.reduce((m, o) => (o.to > m ? o.to : m), ''), d.day) > 19 ? 'font-medium text-red-700' : 'text-slate-500')}><span>ends</span> <span data-keep-words>{clock(r.ops.reduce((m, o) => (o.to > m ? o.to : m), ''))}</span></span> : <span className="text-tiny text-amber-800">Free all day</span>}</div>
                        <div className="relative h-[54px] flex-1">
                          {hours.slice(1).map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(h)}%` }} aria-hidden />)}
                          {r.ops.map((o) => { const s = stateOf(o); const a = x(hourOf(o.from, d.day)); const w = x(hourOf(o.to, d.day)) - a; const id = `theatre:${o.id}`; return (
                            <button key={o.id} type="button" onClick={() => setOpen(open === id ? null : id)} aria-pressed={open === id} disabled={o.hidden} title={[plain(o.name), o.what, plain(o.doctor), clock(o.slot)].filter(Boolean).join(', ')} className={cx('absolute inset-y-[3px] overflow-hidden rounded border-y border-l-[3px] border-r px-1.5 py-px text-left', LOOK[s.look], open === id && 'ring-2 ring-brand ring-offset-1')} style={{ left: `${a}%`, width: `max(calc(${w}% - 2px), 40px)` }}>
                              <span className="block truncate text-xs font-semibold leading-tight" data-keep-words>{o.name ? plain(o.name) : 'Taken'}{o.emergency ? ' !' : ''}</span><span className="block truncate text-tiny leading-tight" data-keep-words>{o.what}</span><span className="block truncate text-tiny leading-tight"><span>{s.note}</span>{s.was ? <span data-keep-words> {s.was}</span> : null}, <span data-keep-words>{plain(o.doctor).replace(/^Dr /, '')}</span></span></button>); })}
                          {now !== null && now >= from && now <= to ? <span className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-red-600" style={{ left: `${x(now)}%` }} aria-hidden /> : null}
                        </div>
                      </div>))}</div>))}
              </div></div>
              <div className="md:hidden">{rooms.filter((r) => r.ops.length > 0).map((r) => <section key={r.id}><h2 className="border-b border-line bg-slate-50 px-3 py-1.5 text-grid font-semibold" data-keep-words>{network ? `${place(r.centre)}, ${r.name}` : r.name}</h2><ul className="divide-y divide-line border-b border-line">{r.ops.map((o) => { const s = stateOf(o); return <li key={o.id}><button type="button" disabled={o.hidden} onClick={() => setOpen(`theatre:${o.id}`)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left"><span className="w-[62px] shrink-0 text-grid font-semibold tabular-nums" data-keep-words>{clock(o.slot)}</span><span className="min-w-0 flex-1"><span className="block truncate text-name font-semibold" data-keep-words>{o.name ? plain(o.name) : 'Taken'}</span><span className="block truncate text-head text-slate-700" data-keep-words>{o.what}</span><span className="block truncate text-xs text-slate-600" data-keep-words>{plain(o.doctor)}</span></span><span className={cx('shrink-0 rounded border px-1.5 py-0.5 text-xs', LOOK[s.look])}><span>{s.note}</span>{s.was ? <span data-keep-words> {s.was}</span> : null}</span></button></li>; })}</ul></section>)}{ops.length === 0 ? <p className="px-4 py-10 text-center text-head font-semibold">No operation is booked on this day.</p> : null}</div>
            </>)}
        </Panel>
        {open ? <Side key={open} id={open} rev={rev} row={null} run={false} onClose={() => setOpen(null)} onSaved={() => saved()} onSkip={() => setOpen(null)} onOpen={setOpen} /> : null}
      </div>
      {d.to_book.length > 0 ? <Panel className="mt-3"><PanelHead title="To be booked" note={<><span data-keep-words>{d.to_book.length}</span> <span>have an admission date and no theatre yet</span></>} />
        <ul className="cells grid sm:grid-cols-2 xl:grid-cols-4">{d.to_book.slice(0, 24).map((k) => <li key={k.id} className="bg-white"><Link href={d.can ? `/ot/new?patient=c:${k.id}` : `/cases/${k.id}`} className="block px-3 py-2 hover:bg-slate-50"><span className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold" data-keep-words>{k.name}</span><span className={cx('ml-auto shrink-0 text-xs', daysFrom(k.planned_on) <= 1 ? 'font-semibold text-red-700' : 'text-slate-600')} data-keep-words>{dayWord(k.planned_on)}</span></span><span className="block truncate text-xs text-slate-600" data-keep-words>{k.what}, {plain(k.doctor)}</span></Link></li>)}</ul></Panel> : null}
    </div>
  );
}
