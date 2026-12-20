'use client';

import { useRef, useState } from 'react';
import { useFormState, useFormStatus } from 'react-dom';
import { addContract, addCorporateLead, addReferral, logVisit, saveAccount, saveReferrer, type NetState } from './actions';

type Option = { value: string; label: string };
const control = 'w-full rounded-lg border border-slate-300 bg-white px-3 text-base outline-none focus:border-brand';

function Go({ label }: { label: string }) {
  const { pending } = useFormStatus();
  return <button type="submit" disabled={pending} className="h-12 w-full rounded-lg bg-brand px-4 text-base font-semibold text-brand-fg disabled:opacity-60">{pending ? '…' : label}</button>;
}
function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return <label className="block"><span className="mb-1 block text-sm font-medium">{label}</span>{children}</label>;
}
function Result({ state, done }: { state: NetState; done: string }) {
  return (
    <>
      {state.saved ? <p role="status" className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-900">{done}</p> : null}
      {state.error ? <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-800">{state.error}</p> : null}
    </>
  );
}
function Pick({ name, value, options, empty }: { name: string; value: string; options: Option[]; empty?: string }) {
  return (
    <select name={name} defaultValue={value} className={`${control} h-12`}>
      {empty !== undefined ? <option value="">{empty}</option> : null}
      {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
    </select>
  );
}

export function ReferrerForm({ centres, staff, current }: { centres: Option[]; staff: Option[]; current?: Record<string, string> }) {
  const [state, action] = useFormState<NetState, FormData>(saveReferrer, {});
  const v = state.values ?? current ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="id" value={current?.id ?? ''} />
      <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} placeholder="For example: Dr. R Mehta" className={`${control} h-12`} /></Field>
      <Field label="Kind"><Pick name="kind" value={v.kind ?? 'doctor'} options={[{ value: 'doctor', label: 'Doctor' }, { value: 'clinic', label: 'Clinic' }, { value: 'hospital', label: 'Hospital or nursing home' }, { value: 'other', label: 'Other' }]} /></Field>
      <Field label="Clinic or hospital name (optional)"><input name="clinic_name" maxLength={160} defaultValue={v.clinic_name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Speciality (optional)"><input name="speciality_text" maxLength={120} defaultValue={v.speciality_text ?? ''} className={`${control} h-12`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Area (optional)"><input name="area" maxLength={80} defaultValue={v.area ?? ''} className={`${control} h-12`} /></Field>
        <Field label="City (optional)"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <Field label="Mobile (optional)"><input name="mobile" inputMode="numeric" defaultValue={v.mobile ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Clinic timings (optional)"><input name="clinic_timings" maxLength={200} defaultValue={v.clinic_timings ?? ''} placeholder="For example: Mon to Sat, 10 am to 1 pm" className={`${control} h-12`} /></Field>
      <Field label="How important (A is highest)"><Pick name="tier" value={v.tier ?? 'B'} options={[{ value: 'A', label: 'A' }, { value: 'B', label: 'B' }, { value: 'C', label: 'C' }]} /></Field>
      <Field label="Health1 centre"><Pick name="centre_id" value={v.centre_id ?? ''} options={centres} empty="Pick a centre" /></Field>
      <Field label="Who looks after this relationship (optional)"><Pick name="owner_staff_id" value={v.owner_staff_id ?? ''} options={staff} empty="Nobody yet" /></Field>
      <Field label="Notes (optional)"><textarea name="notes" maxLength={1000} rows={3} defaultValue={v.notes ?? ''} className={`${control} py-2`} /></Field>
      {current ? <label className="flex items-center gap-3 text-base"><input type="checkbox" name="inactive" defaultChecked={current.active === 'false'} className="h-6 w-6" /><span>No longer in touch</span></label> : null}
      <Go label={current ? 'Save changes' : 'Add referrer'} />
      <Result state={state} done="Saved." />
    </form>
  );
}

/** Log a visit. "Add my location" asks the phone where it is; the visit can be saved without it. */
export function VisitForm({ referrerId, today }: { referrerId: string; today: string }) {
  const [state, action] = useFormState<NetState, FormData>(logVisit, {});
  const [place, setPlace] = useState<{ lat: number; lng: number } | null>(null);
  const [note, setNote] = useState('');
  const form = useRef<HTMLFormElement>(null);
  const locate = () => {
    if (!navigator.geolocation) { setNote('This phone cannot give a location.'); return; }
    setNote('Finding where you are…');
    navigator.geolocation.getCurrentPosition(
      (p) => { setPlace({ lat: p.coords.latitude, lng: p.coords.longitude }); setNote('Location added.'); },
      () => setNote('Location not allowed. You can still save the visit.'), { timeout: 10000 });
  };
  return (
    <form ref={form} action={action} className="space-y-3">
      <input type="hidden" name="referrer_id" value={referrerId} />
      <input type="hidden" name="lat" value={place?.lat ?? ''} /><input type="hidden" name="lng" value={place?.lng ?? ''} />
      <Field label="What happened at the visit"><textarea name="notes" required minLength={3} maxLength={1000} rows={3} defaultValue={state.saved ? '' : state.values?.notes ?? ''} key={state.saved ? 'done' : 'open'} className={`${control} py-2`} /></Field>
      <Field label="Next visit on (optional)"><input type="date" name="next_visit_on" min={today} defaultValue={state.saved ? '' : state.values?.next_visit_on ?? ''} className={`${control} h-12`} /></Field>
      <button type="button" onClick={locate} className="h-12 w-full rounded-lg border border-slate-400 bg-white px-4 text-base font-semibold">Add my location</button>
      {note ? <p className="text-sm text-slate-700">{note}</p> : null}
      <Go label="Log the visit" />
      <Result state={state} done="Visit logged." />
    </form>
  );
}

function PersonFields({ state, who }: { state: NetState; who: string }) {
  const v = state.saved ? {} : state.values ?? {};
  return (
    <>
      <Field label={`${who}'s name`}><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} key={`n${state.saved ? 1 : 0}`} className={`${control} h-12`} /></Field>
      <Field label="Mobile number"><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} key={`m${state.saved ? 1 : 0}`} className={`${control} h-12`} /></Field>
      <Field label="What they need (optional)"><input name="note" maxLength={500} defaultValue={v.note ?? ''} key={`c${state.saved ? 1 : 0}`} className={`${control} h-12`} /></Field>
      <label className="flex items-center gap-3 text-base"><input type="checkbox" name="is_training" className="h-6 w-6" /><span>Practice record</span></label>
    </>
  );
}

export function ReferralForm({ referrerId, referrerName }: { referrerId: string; referrerName: string }) {
  const [state, action] = useFormState<NetState, FormData>(addReferral, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="referrer_id" value={referrerId} />
      <PersonFields state={state} who="Patient" />
      <label className="flex items-start gap-3 text-base"><input type="checkbox" name="share_status" className="mt-1 h-6 w-6 shrink-0" /><span>The patient agrees that {referrerName} may be told how they are doing</span></label>
      <Go label="Add referred patient" />
      <Result state={state} done="Added. The call centre has the lead." />
    </form>
  );
}

export function AccountForm({ centres, staff, current }: { centres: Option[]; staff: Option[]; current?: Record<string, string> }) {
  const [state, action] = useFormState<NetState, FormData>(saveAccount, {});
  const v = state.values ?? current ?? {};
  return (
    <form action={action} className="mt-4 space-y-4 rounded-xl border border-slate-200 bg-white p-4">
      <input type="hidden" name="id" value={current?.id ?? ''} />
      <Field label="Name"><input name="name" required minLength={2} maxLength={160} defaultValue={v.name ?? ''} className={`${control} h-12`} /></Field>
      <Field label="Kind"><Pick name="kind" value={v.kind ?? 'corporate'} options={[{ value: 'corporate', label: 'Company' }, { value: 'insurer', label: 'Insurer' }, { value: 'tpa', label: 'TPA' }, { value: 'government', label: 'Government scheme' }, { value: 'other', label: 'Other' }]} /></Field>
      <Field label="Health1 centre"><Pick name="centre_id" value={v.centre_id ?? ''} options={centres} empty="Pick a centre" /></Field>
      <Field label="Contact person (optional)"><input name="contact_name" maxLength={120} defaultValue={v.contact_name ?? ''} className={`${control} h-12`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Contact mobile (optional)"><input name="contact_mobile" inputMode="numeric" defaultValue={v.contact_mobile ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Contact email (optional)"><input name="contact_email" type="email" maxLength={160} defaultValue={v.contact_email ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Employees (optional)"><input name="employee_count" inputMode="numeric" defaultValue={v.employee_count ?? ''} className={`${control} h-12`} /></Field>
        <Field label="Credit days (optional)"><input name="credit_days" inputMode="numeric" defaultValue={v.credit_days ?? ''} className={`${control} h-12`} /></Field>
      </div>
      <Field label="Who looks after this account (optional)"><Pick name="owner_staff_id" value={v.owner_staff_id ?? ''} options={staff} empty="Nobody yet" /></Field>
      <Field label="Notes (optional)"><textarea name="notes" maxLength={1000} rows={3} defaultValue={v.notes ?? ''} className={`${control} py-2`} /></Field>
      {current ? <label className="flex items-center gap-3 text-base"><input type="checkbox" name="inactive" defaultChecked={current.active === 'false'} className="h-6 w-6" /><span>No longer active</span></label> : null}
      <Go label={current ? 'Save changes' : 'Add account'} />
      <Result state={state} done="Saved." />
    </form>
  );
}

export function ContractForm({ accountId }: { accountId: string }) {
  const [state, action] = useFormState<NetState, FormData>(addContract, {});
  const v = state.saved ? {} : state.values ?? {};
  const k = state.saved ? 1 : 0;
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="account_id" value={accountId} />
      <Field label="Title"><input name="title" required minLength={2} maxLength={160} defaultValue={v.title ?? ''} key={`t${k}`} placeholder="For example: Tariff agreement 2027" className={`${control} h-12`} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Starts on"><input type="date" name="starts_on" required defaultValue={v.starts_on ?? ''} key={`s${k}`} className={`${control} h-12`} /></Field>
        <Field label="Ends on"><input type="date" name="ends_on" required defaultValue={v.ends_on ?? ''} key={`e${k}`} className={`${control} h-12`} /></Field>
      </div>
      <Field label="Note on the tariff (optional)"><input name="tariff_note" maxLength={500} defaultValue={v.tariff_note ?? ''} key={`n${k}`} className={`${control} h-12`} /></Field>
      <Go label="Add contract" />
      <Result state={state} done="Contract added." />
    </form>
  );
}

export function CorporateLeadForm({ accountId }: { accountId: string }) {
  const [state, action] = useFormState<NetState, FormData>(addCorporateLead, {});
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="account_id" value={accountId} />
      <PersonFields state={state} who="Person" />
      <Go label="Add enquiry" />
      <Result state={state} done="Added. The call centre has the lead." />
    </form>
  );
}
