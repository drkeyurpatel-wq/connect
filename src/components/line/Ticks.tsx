import { Check, Minus, X } from 'lucide-react';
import Link from '@/components/shared/Link';

export type TickState = 'done' | 'doing' | 'open' | 'na' | 'stop';
export const SURGERY_TICKS: { key: string; label: string }[] = [
  { key: 'estimate', label: 'Cost' }, { key: 'insurance', label: 'Insurance' }, { key: 'fitness', label: 'Fitness' }, { key: 'theatre', label: 'Theatre' }, { key: 'room', label: 'Room' }, { key: 'told', label: 'Patient told' },
];
const SAY: Record<TickState, string> = { done: 'Done', doing: 'Started', open: 'Not yet', na: 'Not needed', stop: 'Refused' };

function Mark({ s }: { s: TickState }) {
  const base = 'grid h-6 w-6 shrink-0 place-items-center rounded-full';
  if (s === 'done') return <span className={`${base} bg-teal-700 text-white`}><Check className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
  if (s === 'stop') return <span className={`${base} bg-red-700 text-white`}><X className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
  if (s === 'na') return <span className={`${base} text-slate-400`}><Minus className="h-4 w-4" aria-hidden /></span>;
  return <span className={`${base} border-2 ${s === 'doing' ? 'border-amber-600' : 'border-slate-400'}`} aria-hidden>{s === 'doing' ? <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> : null}</span>;
}

/** What has to be ready before an operation, as six marks. The state is always said in words too, for those who do not see the colour. */
export function Ticks({ ticks, hrefs, say }: { ticks: Record<string, TickState>; hrefs?: Record<string, string>; say?: boolean }) {
  return (
    <ul className={say ? 'grid gap-x-6 sm:grid-cols-2' : 'mt-2 flex flex-wrap gap-x-4 gap-y-1.5'}>
      {SURGERY_TICKS.map((t) => {
        const s = ticks[t.key] ?? 'open';
        const text = <><Mark s={s} /><span className={say ? 'text-lg font-semibold' : 'text-base'}>{t.label}</span>{say ? <span className="ml-auto text-base text-slate-600">{SAY[s]}</span> : <span className="sr-only">{SAY[s]}</span>}</>;
        const href = hrefs?.[t.key];
        return <li key={t.key} className={say ? 'border-b border-slate-200' : ''} title={say ? undefined : SAY[s]}>{href ? <Link href={href} className={`flex items-center gap-3 ${say ? 'min-h-14 hover:text-teal-800' : ''}`}>{text}</Link> : <span className={`flex items-center ${say ? 'min-h-14 gap-3' : 'gap-1.5'}`}>{text}</span>}</li>;
      })}
    </ul>
  );
}
