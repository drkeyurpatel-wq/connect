'use client';

import { Act, Go } from '@/components/hq/step-parts';
import { ShowOnce } from '@/components/line/ShowOnce';
import { linkAsk } from '@/lib/stay-links';
import { makeOutcomeLink, type OutcomeLinkState } from './actions';

/** The same questions on the patient's own phone. */
export function OutcomeLinkForm({ followup, phone, language }: { followup: string; phone: string | null; language: string | null }) {
  return (
    <Act<OutcomeLinkState> action={makeOutcomeLink} fields={{ followup_id: followup }} className="space-y-2.5">{(s) => <>
      <p className="text-grid text-slate-700">When the patient has answered, this follow-up closes by itself.</p>
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(language, 'outcome', s.url) }}>It is shown only now: send it, or let the patient scan it.</ShowOnce> : <><Go kind="plain">Make the link</Go><p className="text-xs text-slate-600">With a new one, the link from before stops working.</p></>}</>}
    </Act>
  );
}
