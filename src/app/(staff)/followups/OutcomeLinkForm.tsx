'use client';

import { useFormState } from 'react-dom';
import { Problem, Save } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import { makeOutcomeLink, type OutcomeLinkState } from './actions';

/** The same questions on the patient's own phone. */
export function OutcomeLinkForm({ followup }: { followup: string }) {
  const [state, action] = useFormState<OutcomeLinkState, FormData>(makeOutcomeLink, {});
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" hidden name="followup_id" value={followup} />
      <p className="text-base text-slate-600">Send the link on WhatsApp. When the patient answers, this follow-up closes by itself. A new link stops the old one.</p>
      <Problem error={state.error} />
      {state.url && state.qr ? <ShowOnce url={state.url} qr={state.qr}>Send this now. It is shown only once.</ShowOnce> : <Save kind="plain">Make the link</Save>}
    </form>
  );
}
