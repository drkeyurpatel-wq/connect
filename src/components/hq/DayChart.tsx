'use client';

import { useState } from 'react';
import { dayMonth } from '@/lib/due';

const n = (v: number) => v.toLocaleString('en-IN');
/**
 * One number day by day, as a small area. Moving over it, or stepping through it with the arrow keys, says the day and its number.
 * Drawn as plain shapes: no library, nothing to load.
 */
export function DayChart({ points, label, h = 44, color = '#0f766e' }: { points: [day: string, n: number][]; label: string; h?: number; color?: string }) {
  const [at, setAt] = useState<number | null>(null);
  if (points.length < 2) return null;
  const W = 200; const top = Math.max(1, ...points.map(([, v]) => v)); const x = (i: number) => (i * (W - 4)) / (points.length - 1) + 2; const y = (v: number) => h - 2 - (v / top) * (h - 8);
  const line = points.map(([, v], i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(''); const best = points.reduce((a, p) => (p[1] > a[1] ? p : a), points[0]); const now = at === null ? null : points[at];
  const move = (e: React.PointerEvent<HTMLDivElement>) => { const r = e.currentTarget.getBoundingClientRect(); setAt(Math.max(0, Math.min(points.length - 1, Math.round(((e.clientX - r.left) / r.width) * (points.length - 1))))); };
  return (
    <div className="relative select-none rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand" style={{ height: h }} role="img" tabIndex={0} aria-label={`${label}, day by day from ${dayMonth(points[0][0])} to ${dayMonth(points[points.length - 1][0])}. The most: ${n(best[1])} on ${dayMonth(best[0])}.${now ? ` ${dayMonth(now[0])}: ${n(now[1])}` : ''}`}
      onPointerMove={move} onPointerLeave={() => setAt(null)} onBlur={() => setAt(null)} onKeyDown={(e) => { const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0; if (d) { e.preventDefault(); setAt((v) => Math.max(0, Math.min(points.length - 1, (v ?? (d > 0 ? -1 : points.length)) + d))); } }}>
      <svg viewBox={`0 0 ${W} ${h}`} preserveAspectRatio="none" className="h-full w-full" aria-hidden><path d={`${line}L${x(points.length - 1)} ${h}L${x(0)} ${h}Z`} fill={color} opacity={0.12} /><path d={line} fill="none" stroke={color} strokeWidth={1.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" /></svg>
      {now ? <><span className="pointer-events-none absolute inset-y-0 w-px bg-slate-400" style={{ left: `${(x(at as number) / W) * 100}%` }} aria-hidden /><span className="pointer-events-none absolute h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: `${(x(at as number) / W) * 100}%`, top: y(now[1]), background: color }} aria-hidden />
        <span className="pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded bg-slate-900 px-1.5 py-0.5 text-tiny font-medium text-white" style={(at as number) > points.length / 2 ? { right: `${100 - (x(at as number) / W) * 100}%` } : { left: `${(x(at as number) / W) * 100}%` }} data-keep-words aria-hidden>{dayMonth(now[0])}: {n(now[1])}</span></> : null}
    </div>
  );
}
