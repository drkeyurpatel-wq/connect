import { dayWord } from '@/lib/due';

/** "Not called yet", "Admission date was 23 Dec": the state in fixed words, with its date after it. */
export function State({ state, on }: { state: string; on: string | null }) {
  return <><span>{state}</span>{on ? <span> {dayWord(on)}</span> : null}</>;
}
