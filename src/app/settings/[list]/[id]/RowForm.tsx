'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { makePinLink, saveRow, type PinLinkState, type SaveState } from '../../actions';
import type { Field } from '@/lib/admin/lists';

const control = 'h-12 w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Button({ label, busy, quiet }: { label: string; busy: string; quiet?: boolean }) {
  const { pending } = useFormStatus();
  return (
    <button type="submit" disabled={pending}
      className={`h-12 w-full rounded-lg px-5 text-base font-semibold disabled:opacity-60 sm:w-auto ${quiet ? 'border border-slate-400 bg-white' : 'bg-brand text-brand-fg'}`}>
      {pending ? busy : label}
    </button>
  );
}

export function RowForm({ listKey, id, fields, options, initial }: {
  listKey: string; id: string | null; fields: Field[];
  options: Record<string, { value: string; label: string }[]>; initial: Record<string, string>;
}) {
  const [state, action] = useFormState<SaveState, FormData>(saveRow, {});
  const v = state.values ?? initial;
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4" key={JSON.stringify(v)}>
      <input type="hidden" name="_list" value={listKey} />
      <input type="hidden" name="_id" value={id ?? ''} />
      {fields.map((f) => {
        const value = v[f.name] ?? '';
        if (f.type === 'boolean') {
          return (
            <label key={f.name} className="flex items-start gap-3">
              <input type="checkbox" name={f.name} defaultChecked={value === 'true' || value === 'on'} className="mt-1 h-6 w-6 rounded border-slate-400" />
              <span>
                <span className="block text-base font-medium">{f.label}</span>
                {f.help ? <span className="block text-xs text-slate-500">{f.help}</span> : null}
              </span>
            </label>
          );
        }
        const choices = f.type === 'select' ? f.options ?? [] : f.type === 'lookup' ? options[f.name] ?? [] : null;
        return (
          <label key={f.name} className="block">
            <span className="mb-1 block text-sm font-medium">{f.label}{f.required ? '' : ' (optional)'}</span>
            {choices ? (
              <select name={f.name} defaultValue={value} required={f.required} className={control}>
                <option value="">{f.required ? 'Choose…' : f.emptyLabel ?? 'None'}</option>
                {choices.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
              </select>
            ) : f.type === 'longtext' ? (
              <textarea name={f.name} defaultValue={value} required={f.required} rows={4} maxLength={2000}
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-base outline-none focus:border-brand" />
            ) : (
              <input name={f.name} defaultValue={value} required={f.required} autoComplete="off"
                type={f.type === 'number' ? 'number' : f.type === 'mobile' ? 'tel' : f.type === 'time' ? 'time' : f.type === 'date' ? 'date'
                  : f.type === 'datetime' ? 'datetime-local' : 'text'}
                inputMode={f.type === 'number' || f.type === 'mobile' ? 'numeric' : undefined}
                min={f.min} max={f.max} className={control} />
            )}
            {f.help ? <span className="mt-1 block text-xs text-slate-500">{f.help}</span> : null}
          </label>
        );
      })}
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
      <Button label="Save" busy="Saving…" />
    </form>
  );
}

/** Shown on a staff member's page: makes the one-time link they use to set their PIN. */
export function PinLinkForm({ staffId }: { staffId: string }) {
  const [state, action] = useFormState<PinLinkState, FormData>(makePinLink, {});
  return (
    <section className="mt-4 rounded-xl border border-slate-200 bg-white p-4">
      <h2 className="text-base font-semibold">PIN link</h2>
      <p className="mt-1 text-sm text-slate-600">
        Make a link and send it to this person on WhatsApp. They open it and choose their own PIN. It works once, for 48 hours.
        Making a new link cancels the old one.
      </p>
      <form action={action} className="mt-3">
        <input type="hidden" name="staff_id" value={staffId} />
        <Button label="Make PIN link" busy="Making…" quiet />
      </form>
      {state.error ? <p role="alert" className="mt-2 text-sm text-red-800">{state.error}</p> : null}
      {state.link ? (
        <div className="mt-3 rounded-lg bg-teal-50 p-3">
          <p className="text-sm font-medium text-teal-900">Copy this link now. It will not be shown again.</p>
          <p className="mt-1 select-all break-all rounded bg-white p-2 font-mono text-sm">{state.link}</p>
        </div>
      ) : null}
    </section>
  );
}
