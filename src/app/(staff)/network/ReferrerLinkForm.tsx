'use client';

import { Act, Go } from '@/components/hq/step-parts';
import { ShowOnce } from '@/components/line/ShowOnce';
import { makeReferrerLink, type ReferrerLinkState } from './actions';

/** The referring doctor's own link: shown once with a code, or stopped. */
export function ReferrerLinkForm({ referrerId, live, phone }: { referrerId: string; live: boolean; phone: string | null }) {
  return (
    <Act<ReferrerLinkState> action={makeReferrerLink} fields={{ referrer_id: referrerId }} className="space-y-2.5">{(s) => { const on = !s.stopped && (live || Boolean(s.url)); return (<>
      {s.stopped ? <p role="status" className="font-medium">The link is stopped. The doctor cannot open it any more.</p> : null}
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: `Send a patient to Health1, and see how the patients you sent are doing: ${s.url}` }}>It is shown only now: send it to the doctor, or let them scan it.</ShowOnce> : null}
      <div className="flex flex-wrap gap-2"><Go kind={on ? 'plain' : 'main'} wide={false}>{on ? 'Make a new link' : 'Make the doctor’s link'}</Go>{on ? <Go kind="plain" wide={false} name="stop" value="yes">Stop the link</Go> : null}</div>
      {on ? <p className="text-xs text-slate-600">With a new one, the link from before stops working.</p> : null}</>); }}
    </Act>
  );
}
