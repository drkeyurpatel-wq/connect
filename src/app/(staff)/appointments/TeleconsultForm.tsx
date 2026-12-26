'use client';

import { Act, Field, Go } from '@/components/hq/step-parts';
import { field } from '@/components/hq/ui';
import { ShowOnce } from '@/components/line/ShowOnce';
import { linkAsk } from '@/lib/stay-links';
import { setTeleconsult, type TeleState } from './tele-actions';

/** Paste the doctor's call link; the patient's own link to join is shown once, to send on WhatsApp. */
export function TeleconsultForm({ appointmentId, hasLink, phone, language }: { appointmentId: string; hasLink: boolean; phone: string | null; language: string | null }) {
  return (
    <Act<TeleState> action={setTeleconsult} fields={{ appointment: appointmentId }} className="space-y-2.5">{(s) => <>
      <Field label="The doctor's call link (Google Meet, Zoom, WhatsApp video)"><input name="video" required type="url" inputMode="url" maxLength={500} placeholder="https://meet.google.com/" className={field} autoComplete="off" /></Field>
      <Go kind={s.url ? 'plain' : 'main'}>{hasLink || s.url ? 'Change the link' : 'Save and make the patient’s link'}</Go>{hasLink ? <p className="text-xs text-slate-600">With a new one, the patient’s link from before stops working.</p> : null}
      {s.url && s.qr ? <ShowOnce url={s.url} qr={s.qr} send={{ phone, text: linkAsk(language, 'video', s.url) }}>Send it to the patient now. It is shown only once and opens the call from 15 minutes before the time.</ShowOnce> : null}</>}
    </Act>
  );
}
