import { ArrowRight, Ban, Brush, Clock3, HeartPulse, House, Lock, Plus, ShieldAlert } from 'lucide-react';
import Link from '@/components/shared/Link';
import { cx, Meter } from './ui';

export type BedState = 'free' | 'taken' | 'cleaning' | 'kept' | 'out';
export type BedTile = { id: string; code: string; state: BedState; href?: string; /** Initials or a short name; full names are on the bed's own page. */ who?: string | null; doctor?: string | null; day?: number | null; home?: 'today' | 'tomorrow' | null; flag?: 'watch' | 'infection' | null; since?: string | null; late?: boolean };
const LOOK: Record<BedState, string> = {
  free: 'border-teal-600 bg-white text-teal-800 hover:bg-teal-50', taken: 'border-slate-300 bg-slate-100 text-slate-900 hover:border-slate-500', cleaning: 'border-amber-400 bg-amber-50 text-amber-900 hover:border-amber-600',
  kept: 'border-ai-200 bg-ai-50 text-ai-800 hover:border-ai-600', out: 'border-slate-200 bg-[repeating-linear-gradient(135deg,#f1f5f9_0_5px,#e2e8f0_5px_10px)] text-slate-500',
};

/** One bed as it stands on the floor. Colour is the state, the mark says why, and words are there for the ones that need them. */
export function BedCell({ b }: { b: BedTile }) {
  const inner = (
    <>
      <span className="flex items-center justify-between gap-1"><span className="whitespace-nowrap text-xs font-semibold tabular-nums">{b.code}</span>
        {b.state === 'cleaning' ? <Brush className={cx('h-3 w-3', b.late && 'text-red-700')} aria-hidden /> : b.state === 'kept' ? <Lock className="h-3 w-3" aria-hidden /> : b.state === 'out' ? <Ban className="h-3 w-3" aria-hidden /> : b.state === 'free' ? <Plus className="h-3 w-3" aria-hidden /> : b.flag === 'watch' ? <HeartPulse className="h-3 w-3 text-red-700" aria-hidden /> : b.flag === 'infection' ? <ShieldAlert className="h-3 w-3 text-amber-700" aria-hidden /> : b.home ? <House className={cx('h-3 w-3', b.home === 'today' ? 'text-brand' : 'text-slate-400')} aria-hidden /> : null}</span>
      <span className={cx('block truncate text-tiny', b.state === 'taken' ? 'text-slate-700' : b.late ? 'font-semibold text-red-700' : '')}>{b.state === 'free' ? 'Free' : b.state === 'cleaning' ? b.since ?? 'Cleaning' : b.state === 'out' ? 'Closed' : b.who}</span>
      {b.state === 'taken' && b.day ? <span className={cx('absolute bottom-0 left-0 h-[3px] rounded-b', b.home === 'today' ? 'bg-brand' : b.late ? 'bg-red-600' : 'bg-slate-400')} style={{ width: `${Math.min(100, b.day * 14)}%` }} /> : null}
    </>
  );
  const cls = cx('relative block h-[42px] rounded border px-1.5 py-1 leading-tight', LOOK[b.state]);
  return b.href ? <Link href={b.href} className={cls} title={[b.code, b.who, b.doctor].filter(Boolean).join(', ')}>{inner}</Link> : <span className={cls}>{inner}</span>;
}

export function WardBlock({ name, floor, beds }: { name: string; floor?: string | null; beds: BedTile[] }) {
  const open = beds.filter((b) => b.state !== 'out').length; const taken = beds.filter((b) => b.state === 'taken' || b.state === 'kept').length; const pc = open ? (taken / open) * 100 : 0;
  return (
    <section className="min-w-0">
      <h3 className="flex items-center gap-2 text-grid"><span className="truncate font-semibold">{name}</span>{floor ? <span className="text-xs text-slate-500">{floor}</span> : null}<span className="ml-auto text-xs tabular-nums text-slate-600">{taken} of {open}</span><Meter v={pc} tone={pc > 95 ? 'bad' : pc > 85 ? 'warn' : 'none'} className="w-12" /></h3>
      <div className="mt-1.5 grid grid-cols-[repeat(auto-fill,minmax(74px,1fr))] gap-1.5">{beds.map((b) => <BedCell key={b.id} b={b} />)}</div>
    </section>
  );
}

export type Wants = { id: string; name: string; what: string; from: string; needs: string; wait: string; late: boolean; suggest?: string };
/** Patients who need a bed, with the bed the system would give. */
export function BedQueue({ rows }: { rows: Wants[] }) {
  return (
    <ul className="divide-y divide-line">{rows.map((r) => (
      <li key={r.id} className="px-3 py-2">
        <p className="flex items-baseline gap-2"><span className="truncate text-grid font-semibold">{r.name}</span><span className={cx('ml-auto flex shrink-0 items-center gap-1 text-xs', r.late ? 'font-semibold text-red-700' : 'text-slate-600')}><Clock3 className="h-3 w-3" aria-hidden />{r.wait}</span></p>
        <p className="truncate text-xs text-slate-600">{r.what}</p>
        <p className="mt-1 flex items-center gap-1.5 text-xs"><span className="rounded bg-slate-100 px-1.5 py-px">{r.from}</span><ArrowRight className="h-3 w-3 text-slate-400" aria-hidden /><span className="rounded bg-slate-100 px-1.5 py-px">{r.needs}</span>{r.suggest ? <button type="button" className="ml-auto rounded bg-ai-700 px-2 py-1 font-medium text-white hover:bg-ai-800">Give {r.suggest}</button> : <span className="ml-auto text-slate-500">no bed fits yet</span>}</p>
      </li>))}</ul>
  );
}
