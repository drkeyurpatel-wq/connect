'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { Act, Go } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
import { saveLine, startVersion, useVersion, type CardState } from './actions';

export type DraftLine = { id: string; kind: 'criterion' | 'critical'; label: string; weight: number };

export const StartVersion = () => <Act<CardState> action={startVersion}><Go wide={false}>Start a new version</Go></Act>;
export const UseVersion = ({ scorecardId }: { scorecardId: string }) => <Act<CardState> action={useVersion} fields={{ scorecard_id: scorecardId }}><Go wide={false}>Use this version from now on</Go></Act>;

/** One line of the new version. The button to save it stands there once something is changed. */
export function LineForm({ scorecardId, line }: { scorecardId: string; line: DraftLine }) {
  const [state, action] = useFormState<CardState, FormData>(saveLine, {}); const [label, setLabel] = useState(line.label); const [weight, setWeight] = useState(String(line.weight)); const other = label !== line.label || (line.kind === 'criterion' && weight !== String(line.weight));
  return (
    <form action={action} className="px-3 py-2"><input type="hidden" hidden name="scorecard_id" value={scorecardId} /><input type="hidden" hidden name="item_id" value={line.id} /><input type="hidden" hidden name="kind" value={line.kind} />
      <div className="flex flex-wrap items-center gap-2">
        <input name="label" aria-label="What is checked" value={label} onChange={(e) => setLabel(e.target.value)} required minLength={3} maxLength={160} className={cx(field, 'min-w-0 flex-1 basis-56')} />
        {line.kind === 'criterion' ? <input name="weight" aria-label="Points" type="number" inputMode="numeric" min={0} max={100} value={weight} onChange={(e) => setWeight(e.target.value)} required className={cx(field, '!w-20 text-right tabular-nums')} /> : <input type="hidden" hidden name="weight" value="0" />}
        {other ? <button type="submit" name="do" value="save" className={cx(btn('main'), 'max-lg:h-11')}>Save</button> : <button type="submit" name="do" value="remove" className={cx(btn('quiet'), 'text-red-800 max-lg:h-11')}>Take off</button>}
      </div>
      {state.error ? <p role="alert" className="mt-1.5 text-grid text-red-800">{state.error}</p> : null}
    </form>
  );
}
export function AddLine({ scorecardId, kind }: { scorecardId: string; kind: 'criterion' | 'critical' }) {
  const [state, action] = useFormState<CardState, FormData>(saveLine, {}); const form = useRef<HTMLFormElement>(null); useEffect(() => { if (state.saved) form.current?.reset(); }, [state]);
  return (
    <form ref={form} action={action} className="bg-slate-50 px-3 py-2"><input type="hidden" hidden name="scorecard_id" value={scorecardId} /><input type="hidden" hidden name="kind" value={kind} />
      <div className="flex flex-wrap items-center gap-2">
        <input name="label" aria-label={kind === 'criterion' ? 'One more thing to check' : 'One more critical mistake'} placeholder={kind === 'criterion' ? 'One more thing to check' : 'One more critical mistake'} required minLength={3} maxLength={160} className={cx(field, 'min-w-0 flex-1 basis-56')} />
        {kind === 'criterion' ? <input name="weight" aria-label="Points" type="number" inputMode="numeric" min={0} max={100} defaultValue={10} required className={cx(field, '!w-20 text-right tabular-nums')} /> : <input type="hidden" hidden name="weight" value="0" />}
        <button type="submit" name="do" value="save" className={cx(btn(), 'max-lg:h-11')}>Add</button>
      </div>
      {state.error ? <p role="alert" className="mt-1.5 text-grid text-red-800">{state.error}</p> : null}
    </form>
  );
}
