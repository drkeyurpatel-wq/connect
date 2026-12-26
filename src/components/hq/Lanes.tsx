'use client';

import { ChevronLeft, ChevronRight } from 'lucide-react';
import { clock, dayName } from '@/lib/due';
import { place, plain } from '@/lib/line';
import { btn, cx } from './ui';

export const hourOf = (iso: string, day: string) => (Date.parse(iso) - Date.parse(`${day}T00:00:00+05:30`)) / 3_600_000;
export const hour = (h: number) => `${((h + 11) % 12) + 1} ${h % 24 < 12 ? 'am' : 'pm'}`;
export const LOOK = {
  out: 'border-slate-300 bg-slate-100 text-slate-500 hover:border-slate-500', going: 'border-teal-800 bg-brand text-white hover:bg-teal-800', over: 'border-red-800 bg-red-600 text-white hover:bg-red-700', sent: 'border-teal-600 bg-teal-50 text-teal-950 hover:bg-teal-100', booked: 'border-slate-300 bg-white text-slate-800 hover:border-brand', bad: 'border-amber-500 bg-amber-50 text-amber-950 hover:bg-amber-100', late: 'border-red-600 bg-red-50 text-red-900 hover:bg-red-100',
};
export type Look = keyof typeof LOOK;

/** The days around the chosen one, each with how much is booked, and a day by its date. */
export function DayStrip({ days, day, onGo, from }: { days: { day: string; n: number }[]; day: string; onGo: (day: string) => void; /** The first day that can be picked, where something is booked. */ from?: string }) {
  const plus = (n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
  return (
    <div className="mt-3 flex items-center gap-1 overflow-x-auto"><button type="button" aria-label="The day before" disabled={Boolean(from && day <= from)} onClick={() => onGo(plus(-1))} className={cx(btn(), 'px-1.5')}><ChevronLeft className="h-4 w-4" aria-hidden /></button>
      {days.map((x) => <button key={x.day} type="button" aria-pressed={x.day === day} onClick={() => onGo(x.day)} className={cx('flex h-9 shrink-0 items-center gap-1.5 rounded-md border px-3 text-grid lg:h-8', x.day === day ? 'border-brand bg-teal-50 font-semibold text-teal-900' : 'border-line bg-white text-slate-700 hover:border-brand')}><span>{dayName(x.day)}</span><span className="text-xs tabular-nums text-slate-500">{x.n}</span></button>)}
      <button type="button" aria-label="The day after" onClick={() => onGo(plus(1))} className={cx(btn(), 'px-1.5')}><ChevronRight className="h-4 w-4" aria-hidden /></button>
      <input type="date" aria-label="Another day" value={day} min={from} onChange={(e) => { if (/^\d{4}-\d{2}-\d{2}$/.test(e.target.value)) onGo(e.target.value); }} className="h-9 shrink-0 rounded-md border border-line bg-white px-2 text-grid text-slate-700 hover:border-brand lg:h-8" /></div>
  );
}

export type Block = {
  id: string; from: string; to: string; /** The booked time, for the list on a phone. */ at: string; look: Look; /** Nothing is told of a colleague's patient: the time is taken. */ name: string | null; what?: string | null; doctor?: string | null; /** The state in words, and a time or a number after it. */ note: string; was?: string; mark?: boolean;
  /** What opens beside the board, or a page of its own. */ open: string | null; href?: string;
};
export type Lane = { id: string; name: string; centre_id: string; centre: string; blocks: Block[]; /** After this hour the last end is shown in red. */ late?: number; /** A word under the name, for example that this chair is made for it. */ tag?: string };
/** What is being booked, shown in the day before it is saved. */
export type Ghost = { lane: string; from: number; to: number; bad: boolean; name: string; time: string };

/** The colours of the blocks in words. */
export const Legend = ({ items }: { items: readonly (readonly [string, string])[] }) => <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-line px-3 py-2 text-xs text-slate-600">{items.map(([k, c]) => <span key={k} className="flex items-center gap-1.5"><span className={cx('h-3 w-4 rounded-sm border', c)} aria-hidden /><span>{k}</span></span>)}</div>;

/** It has begun, and at another time than planned: the list on a phone shows when it was, and the plan below. */
const otherTime = (b: Block) => ['going', 'over', 'out'].includes(b.look) && Math.abs(Date.parse(b.from) - Date.parse(b.at)) >= 15 * 60_000;

/** One day of rooms or chairs: a row for each, a block for every patient, and the red line is now. On a phone the same as a list, room by room. */
export function DayLanes({ day, now, lanes, open, onOpen, network, low, first = 8, last = 20, none, ghost, onPress }: { day: string; now: number | null; lanes: Lane[]; open: string | null; onOpen: (b: Block) => void; network: boolean; /** Lower rows, where there are many of them. */ low?: boolean; first?: number; last?: number; none: string; ghost?: Ghost | null; /** An empty place was pressed: the lane and the quarter of an hour. */ onPress?: (lane: string, at: number) => void }) {
  const all = lanes.flatMap((l) => l.blocks); const from = Math.max(0, Math.floor(Math.min(first, ghost?.from ?? first, ...all.map((b) => hourOf(b.from, day))))); const to = Math.min(28, Math.ceil(Math.max(last, ghost?.to ?? last, ...all.map((b) => hourOf(b.to, day)))));
  const x = (h: number) => ((h - from) / (to - from)) * 100; const hours = Array.from({ length: to - from }, (_, i) => from + i); const groups = Array.from(new Map(lanes.map((l) => [l.centre_id, l.centre])).entries()); const line = now === null ? null : hourOf(new Date(now).toISOString(), day);
  const who = (b: Block) => (b.name ? plain(b.name) : 'Taken');
  return (
    <>
      <div className="hidden overflow-x-auto md:block"><div className="min-w-[48rem]">
        <div className="flex border-b border-line text-tiny text-slate-500"><span className="w-[124px] shrink-0" /><div className="relative h-6 flex-1">{hours.map((h) => <span key={h} className="absolute top-1" style={{ left: `${x(h)}%` }}>{hour(h)}</span>)}</div></div>
        {groups.map(([gid, gname]) => (
          <div key={gid}>{network ? <p className="border-b border-line bg-slate-50 px-3 py-1 text-xs font-semibold" data-keep-words>{place(gname)}</p> : null}
            {lanes.filter((l) => l.centre_id === gid).map((l) => { const end = l.blocks.reduce((m, b) => (b.to > m ? b.to : m), ''); return (
              <div key={l.id} className={cx('flex border-b border-line last:border-0', ghost?.lane === l.id && 'bg-teal-50/60')}>
                <div className="flex w-[124px] shrink-0 flex-col justify-center border-r border-line px-2.5 py-1"><span className="truncate text-grid font-semibold" data-keep-words>{l.name}</span>{l.tag ? <span className="text-tiny text-ai-800">{l.tag}</span> : end ? <span className={cx('text-tiny', l.late && hourOf(end, day) > l.late ? 'font-medium text-red-700' : 'text-slate-500')}><span>ends</span> <span data-keep-words>{clock(end)}</span></span> : <span className="text-tiny text-amber-800">Free all day</span>}</div>
                <div onClick={onPress ? (e) => { if ((e.target as HTMLElement).closest('button')) return; const r = e.currentTarget.getBoundingClientRect(); onPress(l.id, Math.max(from, Math.floor((from + ((e.clientX - r.left) / r.width) * (to - from)) * 4) / 4)); } : undefined} className={cx('relative flex-1', low ? 'h-[42px]' : 'h-[54px]', onPress && 'cursor-copy')}>
                  {hours.slice(1).map((h) => <span key={h} className="absolute inset-y-0 w-px bg-line" style={{ left: `${x(h)}%` }} aria-hidden />)}
                  {l.blocks.map((b) => { const a = x(hourOf(b.from, day)); const w = x(hourOf(b.to, day)) - a; const on = b.open !== null && open === b.open; return (
                    <button key={b.id} type="button" onClick={() => onOpen(b)} aria-pressed={on} disabled={!b.open && !b.href} title={[b.name ? plain(b.name) : 'Taken', b.what, plain(b.doctor), clock(b.at)].filter(Boolean).join(', ')} className={cx('absolute inset-y-[3px] overflow-hidden rounded border-y border-l-[3px] border-r px-1.5 py-px text-left', LOOK[b.look], on && 'ring-2 ring-brand ring-offset-1')} style={{ left: `${a}%`, width: `max(calc(${w}% - 2px), 40px)` }}>
                      <span className="block truncate text-xs font-semibold leading-tight" data-keep-words>{who(b)}{b.mark ? ' !' : ''}</span>{low ? null : <span className="block truncate text-tiny leading-tight" data-keep-words>{b.what}</span>}
                      <span className="block truncate text-tiny leading-tight"><span>{b.note}</span>{b.was ? <span data-keep-words> {b.was}</span> : null}{low ? b.what ? <span data-keep-words>, {b.what}</span> : null : b.doctor ? <>, <span data-keep-words>{plain(b.doctor).replace(/^Dr /, '')}</span></> : null}</span></button>); })}
                  {ghost?.lane === l.id ? <span className={cx('pointer-events-none absolute inset-y-[3px] z-10 overflow-hidden rounded border-2 border-dashed px-1.5 py-px', ghost.bad ? 'border-red-600 bg-red-100/80 text-red-950' : 'border-brand bg-teal-100/90 text-teal-950')} style={{ left: `${x(ghost.from)}%`, width: `calc(${x(ghost.to) - x(ghost.from)}% - 2px)` }}><span className="block truncate text-xs font-semibold leading-tight" data-keep-words>{ghost.name}</span><span className="block truncate text-tiny leading-tight" data-keep-words>{ghost.time}</span></span> : null}
                  {line !== null && line >= from && line <= to ? <span className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-red-600" style={{ left: `${x(line)}%` }} aria-hidden /> : null}
                </div>
              </div>); })}</div>))}
      </div></div>
      <div className="md:hidden">{lanes.filter((l) => l.blocks.length > 0).map((l) => <section key={l.id}><h2 className="border-b border-line bg-slate-50 px-3 py-1.5 text-grid font-semibold" data-keep-words>{network ? `${place(l.centre)}, ${l.name}` : l.name}</h2>
        <ul className="divide-y divide-line border-b border-line">{l.blocks.map((b) => <li key={b.id}><button type="button" disabled={!b.open && !b.href} onClick={() => onOpen(b)} className="flex w-full items-start gap-3 px-3 py-2.5 text-left"><span className="w-[62px] shrink-0 text-grid font-semibold tabular-nums"><span data-keep-words>{clock(otherTime(b) ? b.from : b.at)}</span>{otherTime(b) ? <span className="block text-xs font-normal text-slate-600"><span>planned</span> <span data-keep-words>{clock(b.at)}</span></span> : null}</span>
          <span className="min-w-0 flex-1"><span className="block truncate text-name font-semibold" data-keep-words>{who(b)}</span><span className="block truncate text-head text-slate-700" data-keep-words>{b.what}</span><span className="block truncate text-xs text-slate-600" data-keep-words>{plain(b.doctor)}</span></span>
          <span className={cx('shrink-0 rounded border px-1.5 py-0.5 text-xs', LOOK[b.look])}><span>{b.note}</span>{b.was ? <span data-keep-words> {b.was}</span> : null}</span></button></li>)}</ul></section>)}{all.length === 0 ? <p className="px-4 py-10 text-center text-head font-semibold">{none}</p> : null}</div>
    </>
  );
}
