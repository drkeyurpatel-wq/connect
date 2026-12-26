'use client';

import { useState } from 'react';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { btn, cx, field } from '@/components/hq/ui';
import { ShowOnce } from '@/components/line/ShowOnce';
import { linkAsk } from '@/lib/stay-links';
import { setTeleconsult, type TeleState } from './tele-actions';

/** Paste the doctor's call link; the patient's own link to join is shown once, to send on WhatsApp. When there is a call link already, one tap makes a new link for the patient. */
export function TeleconsultForm({ appointmentId, hasLink, phone, language, onMade, onSent }: { appointmentId: string; hasLink: boolean; phone: string | null; language: string | null; /** The link is there, and shown below. */ onMade?: () => void; /** Beside a list: the link is with the patient, and the next step may come. */ onSent?: () => void }) {
  const [paste, setPaste] = useState(!hasLink);
  return (
    <Act<TeleState> action={setTeleconsult} fields={{ appointment: appointmentId }} onDone={() => { setPaste(false); onMade?.(); }} className="space-y-2.5">{(s) => <>
      {paste ? <Field label="The doctor's call link (Google Meet, Zoom, WhatsApp video)"><input name="video" required type="url" inputMode="url" maxLength={500} placeholder="https://meet.google.com/" className={field} autoComplete="off" /></Field> : null}
      <Go kind={s.url || (hasLink && !paste) ? 'plain' : 'main'}>{paste ? 'Save and make the patient’s link' : 'New link for the patient'}</Go>
      {hasLink || s.url ? <p className="text-xs text-slate-600"><span>With a new one, the patient’s link from before stops working.</span>{paste ? null : <> <button type="button" onClick={() => setPaste(true)} className="font-medium text-teal-800 underline underline-offset-2 max-lg:min-h-11">The doctor has another call link</button></>}</p> : null}
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(language, 'video', s.url) }}>Send it to the patient now. It is shown only once and opens the call from 15 minutes before the time.</ShowOnce> : null}{s.url && onSent ? <button type="button" onClick={onSent} className={cx(btn('plain', 'md'), 'w-full max-lg:h-11')}>The patient has the link</button> : null}</>}
    </Act>
  );
}
