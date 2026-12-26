import { Check } from 'lucide-react';
import Link from '@/components/shared/Link';
import { cx } from './ui';

/**
 * The line every patient travels, from the first enquiry to recovery at home. It is the one picture used at every size: across the
 * command centre for the whole network, along the menu, on a patient's chart, and as nine dots on a row of a list.
 */
export type Station = { key: string; label: string; n: number; late: number; href?: string; /** Share of patients lost before the next stop, in per cent, and what is acceptable. */ loss?: number; allow?: number };

/** Some late work is normal in a hospital. A stop turns red when more than a third of its patients are late. */
export const isHot = (s: { n: number; late: number }) => s.late >= 3 && s.late * 3 > s.n;

const H = 158; const MID = 60;

/** The network line: as thick as the number of patients on it, with the patients who are lost on the way running off below. */
export function NetworkLine({ stations, on }: { stations: Station[]; on?: string }) {
  const n = stations.length; const w = 1000 / n; const max = Math.max(...stations.map((s) => s.n), 1);
  const thick = (v: number) => 5 + 17 * Math.sqrt(v / max);
  const at = (i: number) => w * (i + 0.5);
  return (
    <div className="relative" style={{ height: H }}>
      <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 1000 ${H}`} preserveAspectRatio="none" aria-hidden>
        {stations.slice(0, -1).map((s, i) => {
          const a = thick(s.n) / 2; const b = thick(stations[i + 1].n) / 2; const x = at(i); const y = at(i + 1); const c = (y - x) / 2;
          return <path key={s.key} d={`M${x} ${MID - a} C${x + c} ${MID - a} ${y - c} ${MID - b} ${y} ${MID - b} L${y} ${MID + b} C${y - c} ${MID + b} ${x + c} ${MID + a} ${x} ${MID + a} Z`} fill={i % 2 ? '#2dd4bf' : '#26c6b2'} opacity={0.92} />;
        })}
        {stations.slice(0, -1).map((s, i) => {
          if (!s.loss) return null;
          const over = s.loss > (s.allow ?? 0); const t = Math.max(2, s.loss / 4.5); const x = at(i) + w * 0.34; const y = MID + thick(s.n) / 2 - 2;
          return <path key={s.key} d={`M${x} ${y} C${x + 13} ${y} ${x + 16} ${y + 12} ${x + 16} ${y + 42} L${x + 16 + t} ${y + 42} C${x + 16 + t} ${y + 8} ${x + 13 + t} ${y - 2} ${x + 6} ${y - 2} Z`} fill={over ? '#f87171' : '#5b8f8a'} />;
        })}
      </svg>
      <ol className="absolute inset-0 grid" style={{ gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))` }}>
        {stations.map((s) => {
          const hot = isHot(s); const inner = (
            <>
              <span className={cx('absolute inset-x-0 top-1 truncate text-center text-xs', on === s.key ? 'font-semibold text-white' : 'text-teal-100/90 group-hover:text-white')}>{s.label}</span>
              <span className={cx('absolute left-1/2 grid h-[22px] w-[22px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-[3px]', on === s.key ? 'border-white bg-brand' : hot ? 'border-white bg-ink-900' : 'border-white bg-teal-500')} style={{ top: MID }}>{hot ? <span className="h-2 w-2 rounded-full bg-red-400" /> : null}</span>
              <span className="absolute inset-x-0 text-center" style={{ top: MID + 22 }}>
                <span className="block text-xl font-semibold leading-6 tracking-tight text-white tabular-nums">{s.n.toLocaleString('en-IN')}</span>
                <span className={cx('block text-xs tabular-nums', hot ? 'font-medium text-red-300' : 'text-teal-200/80')}>{s.late > 0 ? `${s.late.toLocaleString('en-IN')} late` : 'on time'}</span>
              </span>
            </>
          );
          return (
            <li key={s.key} className="relative">
              {s.href ? <Link href={s.href} className="group absolute inset-0 rounded-md hover:bg-white/5 focus-visible:outline-white">{inner}</Link> : inner}
              {s.loss ? <span className={cx('pointer-events-none absolute right-0 translate-x-1/2 whitespace-nowrap text-tiny font-semibold tabular-nums', s.loss > (s.allow ?? 0) ? 'text-red-300' : 'text-teal-200/70')} style={{ top: MID + 72 }}>{s.loss}% lost</span> : null}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

/** Nine dots: where one patient is on the line, and whether the next step is late. */
export function MiniLine({ at, of = 9, tone = 'none', label, under }: { at: number; of?: number; tone?: 'bad' | 'warn' | 'none'; label: string; /** The words under the dots instead of beside them, for a table cell. */ under?: boolean }) {
  const here = tone === 'bad' ? 'border-red-600 bg-red-600' : tone === 'warn' ? 'border-amber-500 bg-amber-500' : 'border-brand bg-brand';
  return (
    <span className={under ? 'block' : 'inline-flex items-center gap-2'} title={label}>
      <span className={cx('flex items-center', under && 'h-[18px]')} aria-hidden>
        {Array.from({ length: of }, (_, i) => (
          <span key={i} className="flex items-center">
            {i > 0 ? <span className={cx('h-0.5 w-[5px]', i <= at ? 'bg-teal-600' : 'bg-slate-200')} /> : null}
            <span className={cx('rounded-full border', i === at ? cx('h-2.5 w-2.5', here) : cx('h-1.5 w-1.5', i < at ? 'border-teal-600 bg-teal-600' : 'border-slate-300 bg-white'))} />
          </span>
        ))}
      </span>
      <span className={cx('text-xs', under ? 'block truncate' : '', tone === 'bad' ? 'font-medium text-red-700' : 'text-slate-600')}>{label}</span>
    </span>
  );
}

export type Stop = { key: string; label: string; /** What to say under the name: a date or a short fact. */ sub: string | null; state: 'done' | 'here' | 'late' | 'next' | 'skip'; gap?: string | null };
/** One patient's line across the top of the chart: every stop with its date, and how long it took to reach the next. */
export function PatientLine({ stops, on, hrefFor, onPick, can }: { stops: Stop[]; on?: string; hrefFor?: (key: string) => string; /** A stop that can be opened in place, and which ones have something to show. */ onPick?: (key: string) => void; can?: (key: string) => boolean }) {
  const reached = stops.reduce((m, s, i) => (s.state === 'next' || s.state === 'skip' ? m : i), -1);
  return (
    <ol className="flex" style={{ minWidth: `${stops.length * (stops.length > 8 ? 4.7 : 5.7)}rem` }}>
      {stops.map((s, i) => {
        const past = s.state === 'done'; const now = s.state === 'here' || s.state === 'late'; const skip = s.state === 'skip'; const last = i === stops.length - 1; const nextPast = i < reached;
        const body = (
          <>
            <span className={cx('relative z-10 mx-auto grid h-6 w-6 place-items-center rounded-full border-2', past && 'border-brand bg-brand text-white', s.state === 'here' && 'border-brand bg-white ring-4 ring-teal-100', s.state === 'late' && 'border-red-600 bg-white ring-4 ring-red-100', s.state === 'next' && 'border-slate-300 bg-white', skip && 'scale-50 border-brand bg-white')} title={skip ? 'Not needed or not recorded' : undefined}>
              {past ? <Check className="h-3.5 w-3.5" strokeWidth={3} aria-hidden /> : now ? <span className={cx('h-2 w-2 rounded-full', s.state === 'late' ? 'bg-red-600' : 'bg-brand')} /> : null}</span>
            <span className={cx('mt-1.5 block text-center text-grid leading-tight', stops.length > 8 && 'truncate', now ? 'font-semibold' : past ? 'font-medium text-slate-800' : 'text-slate-500', s.state === 'late' && 'text-red-700')}>{s.label}</span>
            <span className={cx('block truncate text-center text-tiny', s.state === 'late' ? 'font-medium text-red-700' : 'text-slate-500')}>{s.sub ?? '\u00a0'}</span>
          </>
        );
        return (
          <li key={s.key} className="relative min-w-0 flex-1">
            {!last ? <span className={cx('absolute left-1/2 top-[19px] h-0.5 w-full', nextPast ? 'bg-brand' : 'bg-slate-200')} aria-hidden /> : null}
            {!last && s.gap ? <span className="absolute left-full top-0 z-10 -translate-x-1/2 whitespace-nowrap bg-white px-1 text-tiny font-medium text-slate-600" style={{ top: 20, transform: 'translate(-50%, -50%)' }}>{s.gap}</span> : null}
            {onPick && (can?.(s.key) ?? true) ? <button type="button" aria-expanded={on === s.key} aria-controls="landmark" onClick={() => onPick(s.key)} className={cx('block w-full rounded-md px-1 pb-1 pt-2 hover:bg-slate-50', on === s.key && 'bg-teal-50 hover:bg-teal-50')}>{body}</button> : hrefFor ? <Link href={hrefFor(s.key)} aria-current={on === s.key ? 'true' : undefined} className={cx('block rounded-md px-1 pb-1 pt-2 hover:bg-slate-50', on === s.key && 'bg-teal-50')}>{body}</Link> : <div className="px-1 pb-1 pt-2">{body}</div>}
          </li>
        );
      })}
    </ol>
  );
}
