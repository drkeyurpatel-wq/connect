'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import Link from '@/components/shared/Link';
import { Foot, Group, Tick, Whole } from '@/components/hq/Office';
import { Act, Field, Go, Pick, Rupees } from '@/components/hq/step-parts';
import { btn, cx, field, TWO } from '@/components/hq/ui';
import type { EventField } from '@/lib/events';
import { checkInDelegate, registerDelegate, saveEvent, saveRow, setDelegateStatus, type EventState } from './actions';

type Option = { value: string; label: string };
const area = 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base xl:text-grid';

/** An event is added or its details are changed. Its programme, faculty and delegates are added on its own page. */
export function EventForm({ centres, types, initial, children }: { centres: Option[]; types: Option[]; initial: Record<string, string>; children?: React.ReactNode }) {
  const [state, action] = useFormState<EventState, FormData>(saveEvent, {}); const v = state.values ?? initial; const isNew = !initial.id;
  const [kind, setKind] = useState(v.programme_type || 'conference'); const [name, setName] = useState(v.name ?? ''); const [start, setStart] = useState(v.start_date ?? '');
  return (
    <form action={action} className={TWO}>
      <input type="hidden" hidden name="id" value={initial.id ?? ''} />
      <div className="min-w-0 space-y-3">
        <Group title="The event">
          <Whole><Pick name="programme_type" label="Kind" options={types.map((t) => [t.value, t.label])} value={kind} onPick={setKind} /></Whole>
          <Whole><Field label="Name"><input name="name" required minLength={3} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus={isNew} autoComplete="off" /></Field></Whole>
          <Field label="Starts"><input type="date" name="start_date" required value={start} onChange={(e) => setStart(e.target.value)} className={field} /></Field>
          <Field label="Ends (leave empty for one day)"><input type="date" name="end_date" min={start || undefined} defaultValue={v.end_date ?? ''} className={field} /></Field>
          <Field label="Hospital that runs it"><select name="centre_id" required defaultValue={v.centre_id || (centres.length === 1 ? centres[0].value : '')} className={field}>{centres.length === 1 ? null : <option value="" disabled>Pick a hospital</option>}{centres.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field>
          <Field label="Venue"><input name="venue_name" maxLength={200} defaultValue={v.venue_name ?? ''} className={field} /></Field>
          <Field label="City"><input name="venue_city" maxLength={80} defaultValue={v.venue_city ?? ''} className={field} /></Field>
          <Field label="Places"><input name="capacity" inputMode="numeric" defaultValue={v.capacity ?? ''} className={field} /></Field>
          <Whole><Field label="One line about it"><input name="tagline" maxLength={200} defaultValue={v.tagline ?? ''} className={field} /></Field></Whole>
          <Whole><Field label="More about it"><textarea name="description" rows={3} maxLength={2000} defaultValue={v.description ?? ''} className={area} /></Field></Whole>
          <Whole><Tick name="registration_open" on={isNew ? true : initial.registration_open === 'true'} note="Switch it off when the places are full or the event is over.">Delegates can register</Tick></Whole>
        </Group>
        <Group title="Who organises it">
          <Field label="Organising team"><input name="organiser_name" maxLength={200} defaultValue={v.organiser_name ?? ''} className={field} /></Field>
          <Field label="Email"><input name="organiser_email" type="email" maxLength={200} defaultValue={v.organiser_email ?? ''} className={field} /></Field>
          <Rupees key={v.budget ?? ''} name="budget" label="Budget" value={v.budget ? Math.round(Number(v.budget) * 100) || null : null} />
        </Group>
        <Group title="Who signs the certificates" note="Up to three. Left empty, the organising team is printed." cols={2}>
          {[1, 2, 3].map((n) => <Whole key={n}><div className="grid gap-3 sm:grid-cols-2"><Field label={`Name ${n}`}><input name={`sig_name_${n}`} maxLength={80} placeholder={n === 1 ? 'For example: Dr K. Patel' : undefined} defaultValue={v[`sig_name_${n}`] ?? ''} className={field} /></Field><Field label={`Title ${n}`}><input name={`sig_title_${n}`} maxLength={60} placeholder={n === 1 ? 'For example: Course Director' : undefined} defaultValue={v[`sig_title_${n}`] ?? ''} className={field} /></Field></div></Whole>)}
        </Group>
        <Foot save={isNew ? 'Add the event' : 'Save the changes'} error={state.error}>{name.trim() ? <b className="font-semibold text-slate-900" data-keep-words>{name.trim()}</b> : 'The name, the hospital and the first day are needed. The rest can come later.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}

function RowField({ f, v, on }: { f: EventField; v: string; on: boolean }) {
  if (f.type === 'boolean') return <div className="self-end"><Tick name={f.name} on={on}>{f.label}</Tick></div>;
  const label = f.required ? f.label : `${f.label} (if any)`;
  const box = f.type === 'select' ? <select name={f.name} required={f.required} defaultValue={v} className={field}><option value="" disabled={f.required}>{f.required ? 'Pick one' : 'Not set'}</option>{f.options?.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
    : f.type === 'longtext' ? <textarea name={f.name} rows={3} maxLength={2000} defaultValue={v} className={area} />
      : <input name={f.name} required={f.required} type={f.type === 'date' || f.type === 'time' ? f.type : 'text'} inputMode={f.type === 'number' || f.type === 'rupees' ? 'numeric' : undefined} maxLength={300} defaultValue={v} className={field} autoComplete="off" />;
  const one = <><Field label={label}>{box}</Field>{f.help ? <p className="mt-1 text-xs text-slate-600">{f.help}</p> : null}</>;
  return f.type === 'longtext' ? <Whole>{one}</Whole> : <div>{one}</div>;
}
/** One row inside an event: a session, a faculty member, a track, a sponsor. What stands there already is shown beside it. */
export function RowForm({ eventId, tab, title, rowId, fields, initial, children }: { eventId: string; tab: string; title: string; rowId: string; fields: EventField[]; initial: Record<string, string>; children?: React.ReactNode }) {
  const [state, action] = useFormState<EventState, FormData>(saveRow, {}); const v = state.values ?? initial;
  return (
    <form action={action} className={TWO}>
      <input type="hidden" hidden name="event_id" value={eventId} /><input type="hidden" hidden name="tab" value={tab} /><input type="hidden" hidden name="row_id" value={rowId} />
      <div className="min-w-0 space-y-3">
        <Group title={title}>{fields.map((f) => <RowField key={f.name} f={f} v={v[f.name] ?? ''} on={rowId ? initial[f.name] === 'true' : true} />)}</Group>
        <Foot save={rowId ? 'Save the changes' : 'Add'} error={state.error}>{rowId ? null : 'Fields marked “if any” can stay empty.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}

/** Somebody registers at the desk or on the phone. The same person is never registered twice for one event. */
export function DelegateForm({ eventId, categories, children }: { eventId: string; categories: Option[]; children?: React.ReactNode }) {
  const [state, action] = useFormState<EventState, FormData>(registerDelegate, {}); const v = state.values ?? {}; const [name, setName] = useState(v.full_name ?? '');
  return (
    <form action={action} className={TWO}>
      <input type="hidden" hidden name="event_id" value={eventId} />
      <div className="min-w-0 space-y-3">
        <Group title="Who it is">
          <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} autoComplete="off" autoFocus className={field} /></Field>
          <Field label="Mobile"><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} autoComplete="off" className={field} /></Field>
          {categories.length > 0 ? <Field label="Registers as"><select name="category_id" defaultValue={v.category_id ?? ''} className={field}><option value="">Not set</option>{categories.map((c) => <option key={c.value} value={c.value}>{c.label}</option>)}</select></Field> : null}
          <Field label="Speciality"><input name="speciality_text" maxLength={120} defaultValue={v.speciality_text ?? ''} className={field} /></Field>
          <Field label="Hospital or organisation"><input name="organisation" maxLength={200} defaultValue={v.organisation ?? ''} className={field} /></Field>
          <Field label="City"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={field} /></Field>
          <Whole><Field label="Note"><input name="notes" maxLength={500} defaultValue={v.notes ?? ''} className={field} /></Field></Whole>
          <Whole><Tick name="is_training" note="For training. It is left out of every number.">Practice record</Tick></Whole>
        </Group>
        {state.twice ? <p role="alert" className="flex flex-wrap items-center gap-3 rounded-lg border border-amber-300 bg-amber-50 p-3 text-grid text-amber-950"><span className="min-w-0 flex-1">This person is registered for this event already.</span><Link href={`/events/${eventId}?q=${encodeURIComponent(state.twice)}`} className={btn('plain', 'md')}>Find them in the list</Link></p> : null}
        <Foot save="Register" error={state.error}>{name.trim() ? <b className="font-semibold text-slate-900" data-keep-words>{name.trim()}</b> : 'A name and a mobile number are enough.'}</Foot>
      </div>
      <aside className="space-y-3">{children}</aside>
    </form>
  );
}

const SAID: Record<string, string> = { checkin: 'Checked in.', food: 'Food given.', gift: 'Kit given.' };
/** What happened at the venue today: came in, had the meal, took the kit. */
export function CheckInButtons({ eventId, registrationId }: { eventId: string; registrationId: string }) {
  const [said, setSaid] = useState('');
  const one = (kind: string, label: string, main?: boolean) => <Act<EventState> action={checkInDelegate} fields={{ event_id: eventId, registration_id: registrationId, scan_type: kind }} onDone={() => setSaid(SAID[kind])} className={cx(main && 'col-span-2')}><Go kind={main ? 'main' : 'plain'}>{label}</Go></Act>;
  return <div className="grid grid-cols-2 gap-2">{one('checkin', 'Check in', true)}{one('food', 'Food given')}{one('gift', 'Kit given')}{said ? <p role="status" className="col-span-2 text-grid font-medium text-emerald-800">{said}</p> : null}</div>;
}

export function StatusForm({ eventId, registrationId, current, statuses }: { eventId: string; registrationId: string; current: string; statuses: Option[] }) {
  const [to, setTo] = useState(current); const [said, setSaid] = useState(false); const why = to === 'cancelled' || to === 'rejected';
  return (
    <Act<EventState> action={setDelegateStatus} fields={{ event_id: eventId, registration_id: registrationId }} onDone={() => setSaid(true)} className="space-y-2.5">
      <Field label="Change it to"><select name="status" value={to} onChange={(e) => { setTo(e.target.value); setSaid(false); }} className={field}>{statuses.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}</select></Field>
      {to !== current ? <><Field label={why ? 'Why' : 'Note (if any)'}><input name="note" required={why} maxLength={300} className={field} /></Field><Go>Save the status</Go></> : said ? <p role="status" className="text-grid font-medium text-emerald-800">Saved.</p> : null}
    </Act>
  );
}
