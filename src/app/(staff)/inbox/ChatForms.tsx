'use client';

import { useState } from 'react';
import { Act, Field, Go } from '@/components/hq/step-parts';
import { field } from '@/components/hq/ui';
import { practiceMessage, type ChatState } from './actions';

/** A pretend message from a patient, so staff can practise answering before WhatsApp is connected. */
export function PracticeMessageForm() {
  const [n, setN] = useState(0); const [said, setSaid] = useState('');
  return (
    <><Act<ChatState> key={n} action={practiceMessage} onDone={(s) => { setSaid(s.notice ?? 'It is in WhatsApp now.'); setN((x) => x + 1); }} className="space-y-2.5">
      <Field label="Name"><input name="name" required maxLength={80} autoComplete="off" className={field} /></Field>
      <Field label="Mobile (not of a real patient)"><input name="mobile" required type="tel" inputMode="numeric" autoComplete="off" className={field} /></Field>
      <Field label="Message"><input name="text" required maxLength={1000} autoComplete="off" className={field} /></Field>
      <Go>Send it in</Go>
    </Act>{said ? <p role="status" className="mt-2 text-grid font-medium text-emerald-800">{said}</p> : null}</>
  );
}
