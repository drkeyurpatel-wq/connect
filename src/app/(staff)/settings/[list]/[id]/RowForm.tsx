'use client';

import { useFormState } from 'react-dom';
import { Go } from '@/components/hq/step-parts';
import { btn, cx, field, Panel, PanelHead } from '@/components/hq/ui';
import { Problem } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import Link from '@/components/shared/Link';
import { isShortCode, type Field } from '@/lib/admin/lists';
import { pinMessage } from '@/lib/staff-admin';
import { makePinLink, saveRow, type PinLinkState, type SaveState } from '../../actions';

type Choices = Record<string, { value: string; label: string }[]>;

function Box({ f, value, choices }: { f: Field; value: string; choices: { value: string; label: string }[] | null }) {
  if (f.type === 'boolean') {
    return (
      <label className="flex min-h-11 items-start gap-2.5 py-1 text-grid md:min-h-0 md:self-end md:pb-2">
        <input type="checkbox" name={f.name} defaultChecked={value === 'true' || value === 'on'} className="mt-0.5 h-5 w-5 shrink-0 accent-teal-700 md:h-4 md:w-4" />
        <span><span className="block font-medium">{f.label}</span>{f.help ? <span className="block text-xs text-slate-600">{f.help}</span> : null}</span>
      </label>
    );
  }
  return (
    <label className={cx('block', f.type === 'longtext' && 'md:col-span-2')}>
      <span className="mb-1 block text-xs font-medium text-slate-700">{f.label}{f.required ? null : <span className="font-normal text-slate-500"> (only if needed)</span>}</span>
      {choices ? (
        <select name={f.name} defaultValue={value} required={f.required} className={field}>
          <option value="">{f.required ? 'Choose' : f.emptyLabel ?? 'None'}</option>
          {choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : f.type === 'longtext' ? <textarea name={f.name} defaultValue={value} required={f.required} rows={value.length > 400 ? 14 : 5} maxLength={2000} className={cx(field, '!h-auto py-2 leading-relaxed')} /> : (
        <input name={f.name} defaultValue={value} required={f.required} autoComplete="off" min={f.min} max={f.max} step={f.decimals ? 'any' : undefined} className={field}
          type={f.type === 'number' ? 'number' : f.type === 'mobile' || f.type === 'phone' ? 'tel' : f.type === 'time' ? 'time' : f.type === 'date' ? 'date' : f.type === 'datetime' ? 'datetime-local' : 'text'}
          inputMode={f.decimals ? 'decimal' : f.type === 'number' || f.type === 'mobile' ? 'numeric' : undefined} />
      )}
      {f.help ? <span className="mt-1 block text-xs text-slate-600">{f.help}</span> : null}
    </label>
  );
}

/** One row of a settings list. The short code is made from the name, and the order in lists is out of the way. */
export function RowForm({ listKey, id, fields, options, initial, locked = false, className = 'mt-3' }: { listKey: string; id: string | null; fields: Field[]; options: Choices; initial: Record<string, string>; /** Only to read. */ locked?: boolean; className?: string }) {
  const [state, action] = useFormState<SaveState, FormData>(saveRow, {});
  const v = state.values ?? initial;
  const code = fields.find(isShortCode); const hasCode = Boolean(id && code && initial[code.name]);
  const main = fields.filter((f) => !isShortCode(f) && f.name !== 'display_order' && (id || f.name !== 'active'));
  const more = fields.filter((f) => f.name === 'display_order' || (isShortCode(f) && !hasCode) || (!id && f.name === 'active'));
  const box = (f: Field) => <Box key={f.name} f={isShortCode(f) ? { ...f, required: false, help: 'Leave empty: it is made from the name.' } : f} value={v[f.name] ?? ''} choices={f.type === 'select' ? f.options ?? [] : f.type === 'lookup' ? options[f.name] ?? [] : null} />;
  return (
    <Panel className={className}>
      <form action={action} key={JSON.stringify(v)}>
        <input type="hidden" hidden name="_list" value={listKey} /><input type="hidden" hidden name="_id" value={id ?? ''} />{hasCode ? <input type="hidden" hidden name="_has_code" value="yes" /> : null}
        <fieldset disabled={locked} className="p-3 md:p-4">
          <div className="grid gap-x-4 gap-y-3 md:grid-cols-2">{main.map(box)}</div>
          {more.length > 0 || hasCode ? (
            <details className="mt-4 border-t border-line pt-2">
              <summary className="flex h-11 cursor-pointer items-center text-grid font-medium text-brand md:h-8">More</summary>
              <div className="grid gap-x-4 gap-y-3 pt-1 md:grid-cols-2">{more.map(box)}{hasCode && code ? <p className="text-grid text-slate-600 md:self-end md:pb-2"><span>Short code</span> <span className="font-medium text-slate-900" data-keep-words>{initial[code.name]}</span></p> : null}</div>
            </details>
          ) : null}
        </fieldset>
        {state.error ? <div className="px-3 pb-3 md:px-4"><Problem error={state.error} /></div> : null}
        {locked ? null : <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50 px-3 py-2.5 md:px-4"><Link href={`/settings/${listKey}`} className={cx(btn('quiet', 'md'))}>Back to the list</Link><Go kind="main" wide={false}>Save</Go></div>}
      </form>
    </Panel>
  );
}

/** Shown on a staff member's page: makes the one-time link they use to set their PIN. */
export function PinLinkForm({ staffId, name, mobile, language, until, since }: { staffId: string; name: string; mobile: string | null; language: string; /** A link that was made and not used yet works until then. */ until: string | null; since: string | null }) {
  const [state, action] = useFormState<PinLinkState, FormData>(makePinLink, {});
  return (
    <Panel>
      <PanelHead title="PIN link" note={since ? <><span>Has a PIN since</span> <span data-keep-words>{since}</span></> : 'No PIN yet'} />
      <div className="p-3 md:p-4"><p className="text-grid text-slate-700">Make a link and send it to this person on WhatsApp. They open it and choose their own PIN. It works once, for 48 hours. A new link cancels the old one, and a new PIN ends every open sign-in of this person.</p>{until && !state.link ? <p className="mt-1.5 text-grid font-medium text-amber-800"><span>A link was made and not used yet. It works until</span> <span data-keep-words>{until}</span>.</p> : null}
        <form action={action} className="mt-3 space-y-3"><input type="hidden" hidden name="staff_id" value={staffId} /><Problem error={state.error} /><Go kind="plain" wide={false}>Make a PIN link</Go></form>
        {state.link ? <div className="mt-3"><ShowOnce url={state.link} send={{ phone: mobile, text: pinMessage(language, name, state.link) }}>Send this link now. It is not shown again.</ShowOnce></div> : null}</div>
    </Panel>
  );
}
