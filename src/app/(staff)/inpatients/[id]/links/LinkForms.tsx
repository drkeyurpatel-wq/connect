'use client';

import { useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { MessageCircle } from 'lucide-react';
import { CopyButton } from '@/components/hq/Side';
import { Pills } from '@/components/hq/step-parts';
import { btn, cx } from '@/components/hq/ui';
import { waLink } from '@/lib/ai';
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
      {state.url && state.qr ? (
        <div role="status" className="flex flex-wrap items-center gap-4 rounded-lg border border-teal-300 bg-teal-50/60 p-3">
          <div className="qr-box w-36 shrink-0 rounded-md bg-white p-1" dangerouslySetInnerHTML={{ __html: state.qr }} />
          <div className="min-w-0 flex-1 basis-48 space-y-2"><p className="text-grid font-semibold">Let the patient scan it, or send it now. It is shown only once.</p><p className="select-all break-all text-xs text-slate-600" data-keep-words>{state.url}</p>
            <div className="flex flex-wrap gap-2">{phone ? <a href={waLink(phone, linkAsk(language, purpose, state.url))} target="_blank" rel="noreferrer" className={btn('main', 'md')}><MessageCircle className="h-4 w-4" aria-hidden /><span>Send on WhatsApp</span></a> : null}<CopyButton text={state.url} /></div></div>
        </div>) : null}
      <Make kind={state.url || again ? 'plain' : 'main'}>{state.url || again ? 'Make a new one' : label}</Make>
      {state.url || again ? <p className="text-xs text-slate-600">The one before then stops working.</p> : null}
    </form>
  );
}
function Make({ kind, children }: { kind: 'main' | 'plain'; children: string }) { const { pending } = useFormStatus(); return <button type="submit" disabled={pending} className={cx(btn(kind, 'md'), 'max-lg:w-full disabled:opacity-60')}>{pending ? 'Saving' : children}</button>; }
