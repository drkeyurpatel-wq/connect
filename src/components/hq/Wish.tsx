import { dayWord } from '@/lib/due';

const PART: Record<string, string> = { morning: 'morning', afternoon: 'afternoon', evening: 'evening' };
/** A state with its day: "Admission on 28 Dec", but "Admission tomorrow". */
export function StateLine({ state, on }: { state: string; on: string | null }) {
  const day = on ? dayWord(on) : ''; const near = /^(today|tomorrow|yesterday)$/.test(day);
  return <><span>{near ? state.replace(/ on$/, '') : state}</span>{day ? <> {near ? <span>{day}</span> : <span data-keep-words>{day}</span>}</> : null}</>;
}
/** When the patient would like to come, as said on the public page. */
export const Wish = ({ on, part }: { on: string; part?: string | null }) => <><StateLine state="Wants to come on" on={on} />{part && PART[part] ? <>, <span>{PART[part]}</span></> : null}</>;
