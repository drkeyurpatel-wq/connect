import clsx from 'clsx';

/**
 * Compact P2C badge for inbox tables + lead headers.
 * Bands: < 30% cold, 30-59 warm, 60-79 hot, 80+ priority.
 */
export function ScoreBadge({ p2c, pltv, size = 'sm' }: { p2c: number | null; pltv?: number | null; size?: 'sm' | 'md' }) {
  if (p2c == null) {
    return (
      <span className={clsx('inline-flex items-center rounded bg-slate-100 font-mono text-slate-400 dark:bg-slate-800', size === 'md' ? 'px-2 py-0.5 text-sm' : 'px-1.5 py-0.5 text-xs')}>
        —
      </span>
    );
  }
  const pct = Math.round(p2c * 100);
  const band =
    pct >= 80 ? 'bg-rose-100 text-rose-700 dark:bg-rose-950 dark:text-rose-300'
    : pct >= 60 ? 'bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300'
    : pct >= 30 ? 'bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300'
    : 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400';
  return (
    <span
      title={pltv ? `PLTV ₹${Math.round(pltv).toLocaleString('en-IN')}` : undefined}
      className={clsx(
        'inline-flex items-center gap-1 rounded font-mono font-medium',
        band,
        size === 'md' ? 'px-2 py-0.5 text-sm' : 'px-1.5 py-0.5 text-xs',
      )}
    >
      {pct}%
    </span>
  );
}
