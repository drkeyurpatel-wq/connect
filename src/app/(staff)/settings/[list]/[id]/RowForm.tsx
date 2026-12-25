'use client';

import { useFormState } from 'react-dom';
import { fieldClass, Problem, Save } from '@/components/line/pick';
import { ShowOnce } from '@/components/line/ShowOnce';
import { isShortCode, type Field } from '@/lib/admin/lists';
import { makePinLink, saveRow, type PinLinkState, type SaveState } from '../../actions';

type Choices = Record<string, { value: string; label: string }[]>;

function Box({ f, value, choices }: { f: Field; value: string; choices: { value: string; label: string }[] | null }) {
  if (f.type === 'boolean') {
    return (
      <label className="flex min-h-12 items-start gap-3 py-1.5 text-base">
        <input type="checkbox" name={f.name} defaultChecked={value === 'true' || value === 'on'} className="mt-0.5 h-6 w-6 shrink-0 accent-teal-700" />
        <span><span className="block font-semibold">{f.label}</span>{f.help ? <span className="block text-slate-600">{f.help}</span> : null}</span>
      </label>
    );
  }
  return (
    <label className="block">
      <span className="mb-1 block text-base font-semibold">{f.label}{f.required ? null : <span className="font-normal text-slate-600"> (only if needed)</span>}</span>
      {choices ? (
        <select name={f.name} defaultValue={value} required={f.required} className={fieldClass}>
          <option value="">{f.required ? 'Choose' : f.emptyLabel ?? 'None'}</option>
          {choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      ) : f.type === 'longtext' ? <textarea name={f.name} defaultValue={value} required={f.required} rows={5} maxLength={2000} className={`${fieldClass} py-2.5`} /> : (
        <input name={f.name} defaultValue={value} required={f.required} autoComplete="off" min={f.min} max={f.max} step={f.decimals ? 'any' : undefined} className={fieldClass}
          type={f.type === 'number' ? 'number' : f.type === 'mobile' ? 'tel' : f.type === 'time' ? 'time' : f.type === 'date' ? 'date' : f.type === 'datetime' ? 'datetime-local' : 'text'}
          inputMode={f.decimals ? 'decimal' : f.type === 'number' || f.type === 'mobile' ? 'numeric' : undefined} />
      )}
      {f.help ? <span className="mt-1 block text-base text-slate-600">{f.help}</span> : null}
    </label>
  );
}

/** One row of a settings list. The short code is made from the name, and the order in lists is out of the way. */
export function RowForm({ listKey, id, fields, options, initial, locked = false }: { listKey: string; id: string | null; fields: Field[]; options: Choices; initial: Record<string, string>; /** Only to read. */ locked?: boolean }) {
  const [state, action] = useFormState<SaveState, FormData>(saveRow, {});
  const v = state.values ?? initial;
  const code = fields.find(isShortCode); const hasCode = Boolean(id && code && initial[code.name]);
  const main = fields.filter((f) => !isShortCode(f) && f.name !== 'display_order' && (id || f.name !== 'active'));
  const more = fields.filter((f) => f.name === 'display_order' || (isShortCode(f) && !hasCode) || (!id && f.name === 'active'));
  const box = (f: Field) => <Box key={f.name} f={isShortCode(f) ? { ...f, required: false, help: 'Leave empty: it is made from the name.' } : f} value={v[f.name] ?? ''} choices={f.type === 'select' ? f.options ?? [] : f.type === 'lookup' ? options[f.name] ?? [] : null} />;
  return (
    <form action={action} className="mt-6 space-y-5" key={JSON.stringify(v)}>
      <input type="hidden" hidden name="_list" value={listKey} /><input type="hidden" hidden name="_id" value={id ?? ''} />{hasCode ? <input type="hidden" hidden name="_has_code" value="yes" /> : null}
      <fieldset disabled={locked} className="space-y-5">
      {main.map(box)}
      {more.length > 0 || hasCode ? (
        <details className="rounded-lg border border-slate-300 px-4 py-1">
          <summary className="flex min-h-12 cursor-pointer items-center text-base font-semibold">More</summary>
          <div className="space-y-5 pb-4 pt-2">{more.map(box)}{hasCode && code ? <p className="text-base text-slate-600"><span>Short code</span> <span className="font-medium text-slate-900" data-keep-words>{initial[code.name]}</span></p> : null}</div>
        </details>
      ) : null}
      </fieldset>
      <Problem error={state.error} />
      {locked ? null : <Save wide>Save</Save>}
    </form>
  );
}

/** Shown on a staff member's page: makes the one-time link they use to set their PIN. */
export function PinLinkForm({ staffId }: { staffId: string }) {
  const [state, action] = useFormState<PinLinkState, FormData>(makePinLink, {});
  return (
    <section className="mt-10 border-t border-slate-200 pt-6">
      <h2 className="text-lg font-semibold">PIN link</h2>
      <p className="mt-1 text-base text-slate-600">Make a link and send it to this person on WhatsApp. They open it and choose their own PIN. It works once, for 48 hours. A new link cancels the old one.</p>
      <form action={action} className="mt-3 space-y-3"><input type="hidden" hidden name="staff_id" value={staffId} /><Problem error={state.error} /><Save kind="plain">Make a PIN link</Save></form>
      {state.link ? <div className="mt-4"><ShowOnce url={state.link}>Copy this link now. It is not shown again.</ShowOnce></div> : null}
    </section>
  );
}
