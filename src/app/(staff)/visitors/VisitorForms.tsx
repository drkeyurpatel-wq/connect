'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, OneOf, Problem, Save } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import { issuePass, stopPass, type PassState } from './actions';

/** A pass for one attendant (any time) or for a visitor (today, in visiting hours). */
export function IssuePassForm({ stayId, hasAttendant }: { stayId: string; hasAttendant: boolean }) {
  const [s, action] = useFormState<PassState, FormData>(issuePass, {}); const [kind, setKind] = useState('visitor');
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="stay" value={stayId} />
      <OneOf name="kind" label="Who is it for?" options={[{ value: 'visitor', label: 'A visitor, today only' }, { value: 'attendant', label: 'The attendant, any time' }]} value={kind} onPick={setKind} />
      {kind === 'attendant' && hasAttendant ? <p className="text-base text-amber-900">The pass of the attendant before stops.</p> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block"><span className="mb-1 block text-base font-semibold">Name</span><input name="name" required minLength={2} maxLength={80} autoComplete="off" className={fieldClass} /></label>
        <label className="block"><span className="mb-1 block text-base font-semibold">Mobile <span className="font-normal text-slate-600">(only if needed)</span></span><input name="mobile" inputMode="tel" maxLength={14} autoComplete="off" className={fieldClass} /></label>
        <label className="block"><span className="mb-1 block text-base font-semibold">Who are they to the patient?</span><input name="relation" maxLength={40} autoComplete="off" className={fieldClass} /></label>
      </div>
      <Problem error={s.error} /><Save>Make the pass</Save>
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr}><span>Pass for</span> <span data-keep-words>{s.name}</span>, <span>code</span> <b className="font-mono text-lg" data-keep-words>{s.code}</b>. <span>Send the link, or let them take a photo of it. It is shown only once.</span></ShowOnce> : null}
    </form>
  );
}

export function StopPassButton({ stayId, passId }: { stayId: string; passId: string }) {
  const [s, action] = useFormState<PassState, FormData>(stopPass, {});
  return <form action={action}><input type="hidden" hidden name="stay" value={stayId} /><input type="hidden" hidden name="pass" value={passId} /><Save kind="plain">Stop the pass</Save><Problem error={s.error} /></form>;
}
