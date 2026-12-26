'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { fieldClass, Problem, Save } from '@/components/line/pick';
import { MessageCircleQuestion } from 'lucide-react';
import { btn } from '@/components/hq/ui';
import { askDesk, type AskState } from '../actions';

/** A question to another desk about this patient. It lands on that desk's list with a time limit, and the answer comes back to the asker. */
export function AskDesk({ person, centre }: { person: string; centre: string }) {
  const [open, setOpen] = useState(false); const [desks, setDesks] = useState<{ id: string; code: string; name: string }[] | null>(null); const [failed, setFailed] = useState(false);
  const [state, action] = useFormState<AskState, FormData>(async (prev, form) => { const r = await askDesk(prev, form); if (!r.error) setOpen(false); return r; }, {});
  const start = () => {
    setOpen(true); setFailed(false);
    if (!desks) fetch(`/api/desks?${new URLSearchParams({ centre })}`).then(async (r) => { if (!r.ok) throw new Error('desks'); setDesks(((await r.json()) as { desks: { id: string; code: string; name: string }[] }).desks); }).catch(() => setFailed(true));
  };
  if (!open) return <div className="flex flex-wrap items-center gap-x-3 gap-y-1"><button type="button" onClick={start} className={btn()}><MessageCircleQuestion className="h-4 w-4" aria-hidden /><span>Ask another desk</span></button>{state.ok ? <p role="status" className="text-grid font-medium text-teal-800">Asked. The answer comes to your list.</p> : null}</div>;
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="person" value={person} /><input type="hidden" hidden name="centre" value={centre} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-[200px_minmax(0,1fr)]">
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">Ask whom?</span>
          <select name="to" required defaultValue="" className={fieldClass}><option value="" disabled>{desks ? 'Pick the desk' : 'Loading the desks'}</option><option value="doctor">The patient’s doctor</option>{desks?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select></label>
        <label className="block"><span className="mb-1 block text-xs font-medium text-slate-600">What do you want to know?</span><input name="question" required minLength={3} maxLength={500} autoFocus placeholder="For example: is the insurance approved? The patient is waiting here." className={fieldClass} /></label></div>
      {failed ? <p role="alert" className="text-grid text-red-800">The desks could not be loaded. Close this and try again.</p> : null}
      <Problem error={state.error} />
      <div className="flex flex-wrap gap-2"><Save>Ask</Save><button type="button" onClick={() => setOpen(false)} className={btn('plain', 'md')}>Close</button></div>
    </form>
  );
}
