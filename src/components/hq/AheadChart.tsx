'use client';

import { useState } from 'react';
import { dayName } from '@/lib/due';
import { busiest, roundTop, type AheadDay } from '@/lib/outlook';
import { cx } from './ui';

const n = (v: number) => v.toLocaleString('en-IN');
const two = (on: string) => new Date(`${on}T00:00:00Z`).toLocaleDateString('en-GB', { weekday: 'short', timeZone: 'UTC' }).slice(0, 2);

/**
 * Fourteen days ahead: the light bar is what this weekday usually brings, the thin line its lowest and highest of the last four weeks, the dark bar what is booked already.
 * The line of words above says one day in full: the busiest, or the one under the finger. The table under the charts has every number.
 */
export function AheadChart({ label, days }: { label: string; days: ({ on: string } & AheadDay)[] }) {
  const [at, setAt] = useState<number | null>(null); const most = busiest(days); const i = at ?? most ?? 0; const d = days[i]; if (!d) return null;
  const top = roundTop(Math.max(...days.map((x) => Math.max(x.high ?? 0, x.mid ?? 0, x.booked)))); const up = (v: number) => `${(v / top) * 100}%`; const sure = days.some((x) => x.mid !== null);
  const find = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(days.length - 1, Math.floor(((e.clientX - r.left) / r.width) * days.length)))); };
  const said = `${dayName(d.on)}, ${d.mid === null ? '' : `about ${n(d.mid)}${d.low !== null && d.high !== null && d.low !== d.high ? ` (${n(d.low)}–${n(d.high)})` : ''}, `}${n(d.booked)} booked`;
  return (
    <div className="px-3 pb-2.5">
      <p className="mb-3 min-h-4 text-xs text-slate-600" aria-live="polite">{at === null && most !== null && sure ? <span>Busiest: </span> : null}<span data-keep-words>{said}</span></p>
      <div className="relative ml-7 select-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" role="img" tabIndex={0} aria-label={`${label}, the next 14 days. ${most !== null && sure ? `Busiest: ${dayName(days[most].on)}, about ${n(days[most].mid as number)}.` : ''} Use the arrow keys for each day.`}
        onPointerMove={find} onPointerDown={find} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={(e) => { const s = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (s) { e.preventDefault(); setAt((v) => Math.max(0, Math.min(days.length - 1, v === null ? (s > 0 ? 0 : days.length - 1) : v + s))); } }}>
        <div className="relative h-28" aria-hidden>
          {[1, 0.5].map((x) => <span key={x} className="absolute inset-x-0 border-t border-slate-200" style={{ bottom: `${x * 100}%` }}><span className="absolute right-full -mt-2 mr-1.5 text-tiny tabular-nums text-slate-500" data-keep-words>{n(top * x)}</span></span>)}
          <div className="absolute inset-0 flex items-end border-b border-slate-400">{days.map((x, j) => (
            <span key={x.on} className={cx('relative h-full flex-1', j === at && 'bg-slate-100')}>
              {x.mid ? <span className="absolute inset-x-[14%] bottom-0 rounded-t border-t-2 border-teal-700 bg-teal-100" style={{ height: up(x.mid) }} /> : null}
              {x.booked ? <span className="absolute inset-x-[14%] bottom-0 rounded-t bg-teal-700" style={{ height: up(x.booked) }} /> : null}
              {x.low !== null && x.high !== null && x.high > x.low ? <span className="absolute left-1/2 w-px -translate-x-1/2 bg-slate-500" style={{ bottom: up(x.low), height: up(x.high - x.low) }} /> : null}
            </span>))}</div>
        </div>
        <div className="flex pt-1 text-center text-tiny leading-[13px] text-slate-600" aria-hidden data-keep-words>{days.map((x, j) => <span key={x.on} className={cx('flex-1 tabular-nums', j === at && 'font-semibold text-slate-900')}>{two(x.on)}<br />{Number(x.on.slice(8))}</span>)}</div>
      </div>
    </div>
  );
}
