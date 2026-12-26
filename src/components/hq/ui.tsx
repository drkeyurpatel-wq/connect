import type { LucideIcon } from 'lucide-react';
import { ArrowDownRight, ArrowUpRight, Minus } from 'lucide-react';

/** The small parts every enterprise screen is made of: panels, chips, meters, risk marks. Dense, quiet, and coloured only by exception. */
export type Tone = 'bad' | 'warn' | 'good' | 'info' | 'none';
const CHIP: Record<Tone, string> = {
  bad: 'bg-red-50 text-red-700 ring-red-200', warn: 'bg-amber-50 text-amber-800 ring-amber-200', good: 'bg-emerald-50 text-emerald-800 ring-emerald-200', info: 'bg-ai-50 text-ai-700 ring-ai-200', none: 'bg-slate-50 text-slate-700 ring-slate-200',
};
export const INK: Record<Tone, string> = { bad: 'text-red-700', warn: 'text-amber-800', good: 'text-emerald-700', info: 'text-ai-700', none: 'text-slate-600' };
export const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** A reason the app worked out: a fixed sentence and, after a colon, the name of a test or a room. The name is not translated. */
export function Why({ children }: { children: string }) {
  const m = /^([^:]*): (?!\d)(.+)$/.exec(children);
  return m ? <span><span>{m[1]}</span>: <span data-keep-words>{m[2]}</span></span> : <span>{children}</span>;
}

export function Panel({ children, className, id }: { children: React.ReactNode; className?: string; id?: string }) {
  return <section id={id} className={cx('min-w-0 rounded-lg border border-line bg-white', className)}>{children}</section>;
}
export function PanelHead({ title, note, children, icon: Icon, tone }: { title: string; note?: React.ReactNode; children?: React.ReactNode; icon?: LucideIcon; tone?: 'ai' | 'bad' }) {
  return (
    <header className={cx('flex min-h-10 items-center gap-2 border-b border-line px-3 py-1.5', tone === 'ai' && 'rounded-t-lg border-ai-100 bg-ai-50', tone === 'bad' && 'rounded-t-lg border-red-200 bg-red-50')}>
      {Icon ? <Icon className={cx('h-4 w-4 shrink-0', tone === 'ai' ? 'text-ai-700' : tone === 'bad' ? 'text-red-700' : 'text-slate-500')} aria-hidden /> : null}
      <h2 className={cx('whitespace-nowrap text-head font-semibold max-md:whitespace-normal max-md:leading-tight', tone === 'ai' && 'text-ai-800', tone === 'bad' && 'text-red-900')}>{title}</h2>
      {note ? <span className="min-w-0 shrink-[9999] truncate text-xs text-slate-500">{note}</span> : null}
      {children ? <div className="ml-auto flex shrink-0 items-center gap-1.5">{children}</div> : null}
    </header>
  );
}

export function Chip({ tone = 'none', children, className }: { tone?: Tone; children: React.ReactNode; className?: string }) {
  return <span className={cx('inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-px text-xs font-medium ring-1 ring-inset', CHIP[tone], className)}>{children}</span>;
}

/** A change against the period before. Whether up is good depends on what is counted. */
/** "3 of 8" written as one text, because other languages put the second number first. */
export const Of = ({ a, b, className }: { a: string | number; b: string | number; className?: string }) => <span className={cx('tabular-nums', className)}>{`${a} of ${b}`}</span>;
export function Delta({ v, unit = '%', upIsGood = true }: { v: number; unit?: string; upIsGood?: boolean }) {
  const good = v === 0 ? null : v > 0 === upIsGood; const Icon = v === 0 ? Minus : v > 0 ? ArrowUpRight : ArrowDownRight;
  return <span className={cx('inline-flex items-center text-xs font-medium', good === null ? 'text-slate-500' : good ? 'text-emerald-700' : 'text-red-700')}><Icon className="h-3.5 w-3.5" aria-hidden />{Math.abs(v)}{unit}</span>;
}

export function Meter({ v, tone = 'none', className }: { v: number; tone?: Tone; className?: string }) {
  const fill = { bad: 'bg-red-600', warn: 'bg-amber-500', good: 'bg-emerald-600', info: 'bg-ai-600', none: 'bg-brand' }[tone];
  return <span className={cx('block h-1.5 overflow-hidden rounded-full bg-slate-200', className)}><span className={cx('block h-full rounded-full', fill)} style={{ width: `${Math.max(2, Math.min(100, v))}%` }} /></span>;
}

export const riskTone = (v: number): Tone => (v >= 70 ? 'bad' : v >= 40 ? 'warn' : 'good');
export const riskWord = (v: number) => (v >= 70 ? 'High' : v >= 40 ? 'Medium' : 'Low');
/** How likely it is that this patient does not come back, 0 to 100. Always with a word, never colour alone. */
export function Risk({ v, wide }: { v: number; wide?: boolean }) {
  const t = riskTone(v); const on = v >= 70 ? 3 : v >= 40 ? 2 : 1; const c = { bad: 'bg-red-600', warn: 'bg-amber-500', good: 'bg-emerald-600' }[t as 'bad' | 'warn' | 'good'];
  return (
    <span className="inline-flex items-center gap-1.5" title={`${riskWord(v)} risk of losing this patient`}>
      <span className="flex items-end gap-px" aria-hidden>{[1, 2, 3].map((i) => <span key={i} className={cx('w-1 rounded-sm', i <= on ? c : 'bg-slate-200')} style={{ height: 4 + i * 3 }} />)}</span>
      <span className={cx('text-grid font-semibold tabular-nums', INK[t])}>{v}</span>{wide ? <span className="text-xs text-slate-600">{riskWord(v)}</span> : null}
    </span>
  );
}

const FACE = ['bg-teal-100 text-teal-900', 'bg-sky-100 text-sky-900', 'bg-amber-100 text-amber-900', 'bg-rose-100 text-rose-900', 'bg-lime-100 text-lime-900', 'bg-violet-100 text-violet-900'];
export const initialsOf = (name: string) => name.replace(/^(dr|mr|mrs|ms|smt|shri)\.?\s+/i, '').split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');
export function Face({ name, size = 'sm' }: { name: string; size?: 'xs' | 'sm' | 'lg' }) {
  const n = Array.from(name).reduce((a, c) => a + c.charCodeAt(0), 0);
  return <span aria-hidden className={cx('grid shrink-0 place-items-center rounded-full font-semibold', FACE[n % FACE.length], size === 'lg' ? 'h-[46px] w-[46px] text-name' : size === 'sm' ? 'h-7 w-7 text-tiny' : 'h-5 w-5 text-[9px]')}>{initialsOf(name)}</span>;
}

const BTN = 'inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md font-medium transition-colors focus-visible:outline-offset-1 disabled:opacity-50';
export const btn = (kind: 'main' | 'plain' | 'quiet' | 'ai' = 'plain', size: 'sm' | 'md' = 'sm') => cx(BTN, size === 'sm' ? 'h-10 px-3 text-head md:h-8 md:px-2.5 md:text-grid' : 'h-11 px-3.5 text-head md:h-10',
  kind === 'main' && 'bg-brand text-white hover:bg-teal-800', kind === 'plain' && 'border border-slate-300 bg-white text-slate-800 hover:border-brand hover:bg-teal-50', kind === 'quiet' && 'text-teal-800 hover:bg-teal-50', kind === 'ai' && 'bg-ai-700 text-white hover:bg-ai-800');

/** The look of a field in a form: tall on a phone, dense on a computer. */
/** A form on the left and what helps beside it. */
export const TWO = 'mt-3 grid grid-cols-1 items-start gap-3 lg:grid-cols-[minmax(0,1fr)_21rem]';
export const field = 'h-11 w-full rounded-md border border-slate-300 bg-white px-2.5 text-base xl:h-9 xl:text-grid';
