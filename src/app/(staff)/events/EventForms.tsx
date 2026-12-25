'use client';

import { useFormState, useFormStatus } from 'react-dom';
import { checkInDelegate, registerDelegate, saveEvent, saveRow, setDelegateStatus, type EventState } from './actions';
import type { EventField } from '@/lib/events';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label, tone = 'main' }: { label: string; tone?: 'main' | 'quiet' }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className={`min-h-12 w-full rounded-lg px-4 py-2 text-base font-semibold disabled:opacity-60 ${tone === 'main' ? 'bg-brand text-brand-fg' : 'border border-slate-400 bg-white'}`}>{pending ? '…' : label}</button>;
}
function Problem({ state }: { state: EventState }) {
  return state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null;
}
function Field({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}{help ? <span className="mt-1 block text-xs text-slate-600">{help}</span> : null}</label>;
}

export function EventForm({ centres, types, initial }: { centres: Option[]; types: Option[]; initial: Record<string, string> }) {
  const [state, action] = useFormState<EventState, FormData>(saveEvent, {});
  const v = state.values ?? initial;
  const isNew = !initial.id;
  return (
    <form action={action} className="mt-4 space-y-4 card p-4">
      <input type="hidden" hidden name="id" value={initial.id ?? ''} />
      <Field label="Name of the event"><input name="name" required minLength={3} maxLength={120} defaultValue={v.name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Kind of event">
        <select name="programme_type" defaultValue={v.programme_type || 'conference'} className={`${control} h-12`}>{types.map((t) => <option key={t.value} value={t.value}>{t.label}</option>)}</select>
      </Field>
      <Field label="Centre that runs it">
        <select name="centre_id" required defaultValue={v.centre_id ?? ''} className={`${control} h-12`}>
          <option value="" disabled>Pick a centre</option>{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}
        </select>
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts"><input type="date" name="start_date" required defaultValue={v.start_date ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Ends"><input type="date" name="end_date" defaultValue={v.end_date ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <Field label="Venue"><input name="venue_name" maxLength={200} defaultValue={v.venue_name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="City"><input name="venue_city" maxLength={80} defaultValue={v.venue_city ?? ''} className={`${control} h-12`} /></Field>
      <Field label="One line about it (optional)"><input name="tagline" maxLength={200} defaultValue={v.tagline ?? ''} className={`${control} h-12`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Places (optional)"><input name="capacity" inputMode="numeric" defaultValue={v.capacity ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Budget in rupees (optional)"><input name="budget" inputMode="numeric" defaultValue={v.budget ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <Field label="Organising team (optional)"><input name="organiser_name" maxLength={200} defaultValue={v.organiser_name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Organiser’s email (optional)"><input name="organiser_email" type="email" maxLength={200} defaultValue={v.organiser_email ?? ''} className={`${control} h-12`} /></Field>
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium">Names printed on certificates (optional)</legend>
        <p className="text-xs text-slate-600">Up to three people who sign the certificates, with their title. Left empty, the organising team is printed.</p>
        {[1, 2, 3].map((n) => (
          <div key={n} className="grid grid-cols-2 gap-2">
            <input name={`sig_name_${n}`} maxLength={80} placeholder="Name, e.g. Dr K. Patel" aria-label={`Signatory ${n} name`} defaultValue={v[`sig_name_${n}`] ?? ''} className={`${control} h-12`} />
            <input name={`sig_title_${n}`} maxLength={60} placeholder="Title, e.g. Course Director" aria-label={`Signatory ${n} title`} defaultValue={v[`sig_title_${n}`] ?? ''} className={`${control} h-12`} />
          </div>
        ))}
      </fieldset>
      <Field label="Description (optional)"><textarea name="description" rows={3} maxLength={2000} defaultValue={v.description ?? ''} className={`${control} py-2`} /></Field>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="registration_open" defaultChecked={isNew ? true : initial.registration_open === 'true'} className="h-5 w-5" /> Registration is open</label>
      <Go label={isNew ? 'Add event' : 'Save changes'} />
      <Problem state={state} />
    </form>
  );
}

export function RowForm({ eventId, tab, rowId, fields, initial }: { eventId: string; tab: string; rowId: string; fields: EventField[]; initial: Record<string, string> }) {
  const [state, action] = useFormState<EventState, FormData>(saveRow, {});
  const v = state.values ?? initial;
  return (
    <form action={action} className="mt-4 space-y-4 card p-4">
      <input type="hidden" hidden name="event_id" value={eventId} /><input type="hidden" hidden name="tab" value={tab} /><input type="hidden" hidden name="row_id" value={rowId} />
      {fields.map((f) => f.type === 'boolean' ? (
        <label key={f.name} className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name={f.name} defaultChecked={rowId ? initial[f.name] === 'true' : true} className="h-5 w-5" /> {f.label}</label>
      ) : (
        <Field key={f.name} label={`${f.label}${f.required ? '' : ' (optional)'}`} help={f.help}>
          {f.type === 'select' ? (
            <select name={f.name} required={f.required} defaultValue={v[f.name] ?? ''} className={`${control} h-12`}>
              <option value="" disabled={f.required}>{f.required ? 'Pick one' : 'Not set'}</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
          ) : f.type === 'longtext' ? <textarea name={f.name} rows={3} maxLength={2000} defaultValue={v[f.name] ?? ''} className={`${control} py-2`} />
            : <input name={f.name} required={f.required} type={f.type === 'date' ? 'date' : f.type === 'time' ? 'time' : 'text'} inputMode={f.type === 'number' || f.type === 'rupees' ? 'numeric' : undefined} defaultValue={v[f.name] ?? ''} className={`${control} h-12`} />}
        </Field>
      ))}
      <Go label={rowId ? 'Save changes' : 'Add'} />
      <Problem state={state} />
    </form>
  );
}

export function DelegateForm({ eventId, categories }: { eventId: string; categories: Option[] }) {
  const [state, action] = useFormState<EventState, FormData>(registerDelegate, {});
  const v = state.values ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 card p-4">
      <input type="hidden" hidden name="event_id" value={eventId} />
      <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} autoComplete="off" className={`${control} h-12`} /></Field>
      <Field label="Mobile number"><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="off" className={`${control} h-12`} /></Field>
      {categories.length > 0 ? (
        <Field label="Category">
          <select name="category_id" defaultValue={v.category_id ?? ''} className={`${control} h-12`}><option value="">No category</option>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </Field>
      ) : null}
      <Field label="Hospital or organisation (optional)"><input name="organisation" maxLength={200} defaultValue={v.organisation ?? ''} className={`${control} h-12`} /></Field>
      <Field label="City (optional)"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Speciality (optional)"><input name="speciality_text" maxLength={120} defaultValue={v.speciality_text ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Note (optional)"><input name="notes" maxLength={500} defaultValue={v.notes ?? ''} className={`${control} h-12`} /></Field>
      <label className="flex min-h-11 items-center gap-3 text-sm"><input type="checkbox" name="is_training" className="h-5 w-5" /> Practice record (for training, not a real person)</label>
      <Go label="Register delegate" />
      <Problem state={state} />
    </form>
  );
}

export function CheckInButton({ eventId, registrationId, kind, label, tone }: { eventId: string; registrationId: string; kind: string; label: string; tone?: 'main' | 'quiet' }) {
  const [state, action] = useFormState<EventState, FormData>(checkInDelegate, {});
  return (
    <form action={action} className="space-y-2">
      <input type="hidden" hidden name="event_id" value={eventId} /><input type="hidden" hidden name="registration_id" value={registrationId} /><input type="hidden" hidden name="scan_type" value={kind} />
      <Go label={label} tone={tone} />
      <Problem state={state} />
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Recorded.</p> : null}
    </form>
  );
}

export function StatusForm({ eventId, registrationId, current, statuses }: { eventId: string; registrationId: string; current: string; statuses: Option[] }) {
  const [state, action] = useFormState<EventState, FormData>(setDelegateStatus, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" hidden name="event_id" value={eventId} /><input type="hidden" hidden name="registration_id" value={registrationId} />
      <Field label="Status">
        <select name="status" defaultValue={current} className={`${control} h-12`}>{statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select>
      </Field>
      <Field label="Reason (needed to cancel or not accept)"><input name="note" maxLength={300} className={`${control} h-12`} /></Field>
      <Go label="Save status" tone="quiet" />
      <Problem state={state} />
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">Status saved.</p> : null}
    </form>
  );
}
