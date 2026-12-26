'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { dayName } from '@/lib/due';
import { btn, field, cx } from '@/components/hq/ui';
import { setGoingHome, type BedState } from '../actions';

function Go() { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn('plain'), 'max-lg:h-11')}>{pending ? 'Saving' : 'Save'}</button>; }
/** The day a patient goes home, written down where it is missing. What is usual for this treatment is picked already. */
export function DayForm({ stay, name, days, first }: { stay: string; name: string; days: string[]; first: string }) {
  const [state, action] = useFormState<BedState, FormData>(setGoingHome, {});
  return (
    <form action={action} className="flex flex-wrap items-center justify-end gap-1.5"><input type="hidden" hidden name="admission" value={stay} />
      <select name="on" defaultValue={first} aria-label={`Day for going home, ${name}`} className={cx(field, '!w-auto lg:!h-8')}>{days.map((d) => <option key={d} value={d}>{dayName(d)}</option>)}</select><Go />
      {state.error ? <span role="alert" className="basis-full text-right text-xs font-medium text-red-800">{state.error}</span> : null}
    </form>
  );
}
