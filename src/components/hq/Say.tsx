import type { Bit } from '@/lib/patient-chart';

/** A sentence of fixed words and facts. Every fixed part stands in its own element, so that it can be shown in Gujarati or Hindi. */
export function Say({ bits }: { bits: Bit[] }) {
  return <>{bits.map((b, i) => { const mark = typeof b === 'string' && /^[,:] ?$/.test(b); return <span key={i}>{i > 0 && !mark && !(typeof bits[i - 1] === 'string' && /^[,:] ?$/.test(bits[i - 1] as string)) ? ' ' : ''}{typeof b === 'string' ? (mark ? b : <span>{b}</span>) : <span data-keep-words>{b.d}</span>}</span>; })}</>;
}
