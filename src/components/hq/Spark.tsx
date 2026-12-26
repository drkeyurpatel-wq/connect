import { cx } from './ui';

/** Small charts drawn as plain shapes: no library, no loading, the same on a wall screen and in a table row. */
export function Spark({ points, tone = 'teal', w = 72, h = 22 }: { points: number[]; tone?: 'teal' | 'red' | 'white'; w?: number; h?: number }) {
  const lo = Math.min(...points); const hi = Math.max(...points); const span = hi - lo || 1; const x = (i: number) => (i * (w - 4)) / (points.length - 1) + 2; const y = (v: number) => h - 3 - ((v - lo) / span) * (h - 6);
  const c = { teal: '#0f766e', red: '#dc2626', white: '#99f6e4' }[tone]; const d = points.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join('');
  return <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} aria-hidden className="shrink-0"><path d={`${d}L${x(points.length - 1)} ${h}L${x(0)} ${h}Z`} fill={c} opacity={0.1} /><path d={d} fill="none" stroke={c} strokeWidth={1.5} strokeLinejoin="round" /><circle cx={x(points.length - 1)} cy={y(points[points.length - 1])} r={2.2} fill={c} /></svg>;
}

export type DayBar = { label: string; parts: { key: string; n: number; color: string }[]; cap: number; now?: boolean };
/** Days side by side against what we have: the part above the line is the shortfall. */
export function CapacityBars({ days, h = 132 }: { days: DayBar[]; h?: number }) {
  const max = Math.max(...days.map((d) => Math.max(d.cap, d.parts.reduce((a, p) => a + p.n, 0)))) * 1.08;
  return (
    <div className="flex items-end gap-2" style={{ height: h + 34 }}>
      {days.map((d) => {
        const total = d.parts.reduce((a, p) => a + p.n, 0); const over = total > d.cap;
        return (
          <div key={d.label} className="relative flex min-w-0 flex-1 flex-col justify-end">
            <span className={cx('mb-0.5 text-center text-xs font-semibold tabular-nums', over ? 'text-red-700' : 'text-slate-800')}>{Math.round((total / d.cap) * 100)}%</span>
            <div className="relative flex flex-col-reverse gap-px" style={{ height: (Math.max(total, d.cap) / max) * h }}>
              {d.parts.map((p) => <span key={p.key} className="w-full first:rounded-b-sm last:rounded-t-sm" style={{ height: (p.n / max) * h, background: p.color }} title={`${p.key}: ${p.n}`} />)}
              <span className={cx('absolute -inset-x-1 border-t-2 border-dashed', over ? 'border-red-600' : 'border-slate-400')} style={{ bottom: (d.cap / max) * h }} aria-hidden />
            </div>
            <span className={cx('mt-1 truncate text-center text-tiny', d.now ? 'font-semibold text-slate-900' : 'text-slate-500')}>{d.label}</span>
          </div>
        );
      })}
    </div>
  );
}
