'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { ShowOnce } from '@/components/line/ShowOnce';
import { Pills } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { linkAsk, MOMENT_WORD } from '@/lib/stay-links';
import { makePatientLink, type LinkState } from '../../actions';

/** Makes a link and shows it once with its code: let the patient scan it, send it on WhatsApp or copy it. It cannot be shown again, only replaced. */
export function LinkForm({ admissionId, purpose, label, given, again, phone, language }: { admissionId: string; purpose: 'bedside' | 'survey'; label: string; /** Moments that have feedback already. */ given?: string[]; again: boolean; phone: string | null; language: string | null }) {
  const [state, action] = useFormState<LinkState, FormData>(makePatientLink, {}); const left = Object.keys(MOMENT_WORD).filter((k) => !given?.includes(k)); const [moment, setMoment] = useState(left[0] ?? '');
  if (purpose === 'survey' && left.length === 0) return <p className="text-grid text-slate-600">The patient has answered both times.</p>;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="admission_id" value={admissionId} /><input type="hidden" hidden name="purpose" value={purpose} />
      {purpose === 'survey' ? <><input type="hidden" hidden name="moment" value={moment} /><Pills label="When does the patient answer?" options={Object.fromEntries(left.map((k) => [k, MOMENT_WORD[k]]))} value={moment} onPick={setMoment} /></> : null}
      {state.error ? <p role="alert" className="text-grid font-medium text-red-700">{state.error}</p> : null}
      {state.url && state.qr ? <ShowOnce url={state.url} qr={state.qr} send={{ phone, text: linkAsk(language, purpose, state.url) }}>Let the patient scan it, or send it now. It is shown only once.</ShowOnce> : null}
      <Make kind={state.url || again ? 'plain' : 'main'}>{state.url || again ? 'Make a new one' : label}</Make>
      {state.url || again ? <p className="text-xs text-slate-600">The one before then stops working.</p> : null}
    </form>
  );
}
function Make({ kind, children }: { kind: 'main' | 'plain'; children: string }) { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn(kind, 'md'), 'max-lg:w-full disabled:opacity-60')}>{pending ? 'Saving' : children}</button>; }
