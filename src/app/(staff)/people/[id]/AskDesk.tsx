'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, Problem, Save } from '@/components/line/pick';
import { buttonClass } from '@/components/line/Slip';
import { askDesk, type AskState } from '../actions';

/** A question to another desk about this patient. It lands on that desk's list with a time limit, and the answer comes back to the asker. */
export function AskDesk({ person, centre }: { person: string; centre: string }) {
  const [open, setOpen] = useState(false); const [desks, setDesks] = useState<{ id: string; code: string; name: string }[] | null>(null); const [failed, setFailed] = useState(false);
  const [state, action] = useFormState<AskState, FormData>(async (prev, form) => { const r = await askDesk(prev, form); if (!r.error) setOpen(false); return r; }, {});
  const start = () => {
    setOpen(true); setFailed(false);
    if (!desks) fetch(`/api/desks?${new URLSearchParams({ centre })}`).then(async (r) => { if (!r.ok) throw new Error('desks'); setDesks(((await r.json()) as { desks: { id: string; code: string; name: string }[] }).desks); }).catch(() => setFailed(true));
  };
  if (!open) return <div className="flex flex-wrap items-center gap-x-4 gap-y-1"><button type="button" onClick={start} className={buttonClass('plain')}>Ask another desk</button>{state.ok ? <p role="status" className="text-base font-medium text-teal-800">Asked. The answer comes to your list.</p> : null}</div>;
  return (
    <form action={action} className="w-full space-y-4 rounded-lg border border-slate-300 p-4">
      <input type="hidden" hidden name="person" value={person} /><input type="hidden" hidden name="centre" value={centre} />
      <label className="block sm:max-w-sm"><span className="mb-1 block text-base font-semibold">Ask whom?</span>
        <select name="to" required defaultValue="" className={fieldClass}><option value="" disabled>{desks ? 'Pick the desk' : 'Loading the desks'}</option><option value="doctor">The patient’s doctor</option>{desks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
      {failed ? <p role="alert" className="text-base text-red-900">The desks could not be loaded. Close this and try again.</p> : null}
      <label className="block"><span className="mb-1 block text-base font-semibold">What do you want to know?</span><textarea name="question" required minLength={3} maxLength={500} rows={2} autoFocus placeholder="For example: is the insurance approved? The patient is waiting here." className={`${fieldClass} py-2.5`} /></label>
      <Problem error={state.error} />
      <div className="flex flex-wrap gap-2"><Save>Ask</Save><button type="button" onClick={() => setOpen(false)} className={buttonClass('plain')}>Close</button></div>
    </form>
  );
}
