'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Tick } from '@/components/hq/Office';
import { Field, Go } from '@/components/hq/step-parts';
import { btn, cx, field, Panel, PanelHead } from '@/components/hq/ui';
import { createApiKey, type ApiKeyState } from '../actions';

/** A key for another system, such as the website. It is shown once and only its fingerprint is kept. */
export function KeyForm({ centres, all }: { centres: { value: string; label: string }[]; /** May make a key for all hospitals. */ all: boolean }) {
  const [state, action] = useFormState<ApiKeyState, FormData>(createApiKey, {}); const [copied, setCopied] = useState(false);
  const copy = () => { if (state.key) void navigator.clipboard.writeText(state.key).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2500); }); };
  return (
    <Panel><PanelHead title="Make a new key" />
      {state.key ? <div role="status" className="space-y-2 border-b border-line bg-teal-50 p-3 text-grid text-teal-950"><p><span>The key for</span> <b className="font-semibold" data-keep-words>{state.name}</b>. <span>Copy it now for whoever sets up that system. It is not shown again.</span></p><p className="select-all break-all rounded-md border border-teal-200 bg-white p-2 font-mono text-xs" data-testid="new-key" data-keep-words>{state.key}</p><button type="button" onClick={copy} className={cx(btn('plain', 'md'), 'w-full max-lg:h-11')}>{copied ? 'Copied' : 'Copy the key'}</button></div> : null}
      <form action={action} className="space-y-3 p-3">
        <Field label="Which system is it for?"><input name="name" required maxLength={40} placeholder="For example: website" autoComplete="off" className={field} /></Field>
        <fieldset><legend className="text-xs font-medium text-slate-600">What may it do?</legend><Tick name="leads:write" on>Send enquiries in</Tick><Tick name="leads:read">Read enquiries</Tick><Tick name="events:read">Read what happened</Tick></fieldset>
        <Field label="For which hospital?"><select name="centre_id" defaultValue={all ? '' : centres[0]?.value} className={field}>{all ? <option value="">All hospitals</option> : null}{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
        <Go>Make the key</Go>
        {state.error ? <p role="alert" className="rounded-md bg-red-50 px-2.5 py-2 text-grid text-red-800">{state.error}</p> : null}
      </form>
    </Panel>
  );
}
