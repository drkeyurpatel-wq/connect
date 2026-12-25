import { Check, Minus, X } from 'lucide-react';
import Link from '@/components/shared/Link';

export type TickState = 'done' | 'doing' | 'open' | 'na' | 'stop';
type Words = Record<TickState, string>;
const say = (done: string, open: string, doing = 'Started', stop = 'Stuck'): Words => ({ done, open, doing, stop, na: 'Not needed' });
/** The six things that have to be ready before an operation, and what each state means for that one. */
export const SURGERY_TICKS: { key: string; label: string; say: Words }[] = [
  { key: 'estimate', label: 'Cost', say: say('The family agreed', 'Not told yet', 'Told, not agreed yet') }, { key: 'insurance', label: 'Insurance', say: say('Approved', 'Not sent yet', 'With the insurer', 'Refused') },
  { key: 'fitness', label: 'Fitness', say: say('Fit', 'Not checked yet') }, { key: 'theatre', label: 'Theatre', say: say('Booked', 'Not booked yet', 'Booked before the admission day') },
  { key: 'room', label: 'Bed', say: say('Kept', 'Not kept yet') }, { key: 'told', label: 'Patient told', say: say('Told', 'Not told yet') },
];

function Mark({ s }: { s: TickState }) {
  const base = 'grid h-6 w-6 shrink-0 place-items-center rounded-full';
  if (s === 'done') return <span className={`${base} bg-teal-700 text-white`}><Check className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
  if (s === 'stop') return <span className={`${base} bg-red-700 text-white`}><X className="h-4 w-4" strokeWidth={3} aria-hidden /></span>;
  if (s === 'na') return <span className={`${base} text-slate-400`}><Minus className="h-4 w-4" aria-hidden /></span>;
  return <span className={`${base} border-2 ${s === 'doing' ? 'border-amber-600' : 'border-slate-400'}`} aria-hidden>{s === 'doing' ? <span className="h-2.5 w-2.5 rounded-full bg-amber-600" /> : null}</span>;
}

/** What has to be ready before an operation, as six marks. The state is always said in words too, for those who do not see the colour. */
export function Ticks({ ticks, hrefs, say: full }: { ticks: Record<string, TickState>; hrefs?: Record<string, string>; say?: boolean }) {
  return (
    <ul className={full ? 'border-t border-slate-200' : 'mt-2 flex flex-wrap gap-x-4 gap-y-1.5'}>
      {SURGERY_TICKS.map((t) => {
        const s = ticks[t.key] ?? 'open'; const word = t.say[s];
        const text = <><Mark s={s} /><span className={full ? 'text-lg font-semibold' : 'text-base'}>{t.label}</span>{full ? <span className={`ml-auto text-right text-base ${s === 'stop' ? 'font-semibold text-red-700' : 'text-slate-600'}`}>{word}</span> : <span className="sr-only">{word}</span>}</>;
        const href = hrefs?.[t.key];
        return <li key={t.key} className={full ? 'border-b border-slate-200' : ''} title={full ? undefined : word}>{href ? <Link href={href} className={`flex items-center gap-3 ${full ? 'min-h-14 hover:text-teal-800' : ''}`}>{text}</Link> : <span className={`flex items-center ${full ? 'min-h-14 gap-3' : 'gap-1.5'}`}>{text}</span>}</li>;
      })}
    </ul>
  );
}
