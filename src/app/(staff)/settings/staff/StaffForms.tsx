'use client';

import { useState } from 'react';
import { useFormState } from 'react-dom';
import { Act, Field, field, Go, Sure } from '@/components/hq/step-parts';
import { btn, Chip, cx, Panel, PanelHead } from '@/components/hq/ui';
import { Problem } from '@/components/line/pick';
import Link from '@/components/shared/Link';
import { sameDoctor, type FreeDoctor, type StaffCard, type StaffChoices } from '@/lib/staff-admin';
import { addPerson, giveRole, setDoctor, takeRole, type StaffState } from './actions';

const doctorText = (d: FreeDoctor) => `${d.name}, ${d.speciality}`;
/** The doctors nobody signs in as yet. The one with the same name is chosen beforehand. */
function DoctorPick({ doctors, centre, name, value, onPick }: { doctors: FreeDoctor[]; centre: string; name: string; value: string | null; onPick: (v: string) => void }) {
  const here = doctors.filter((d) => d.centre === centre); const others = doctors.filter((d) => d.centre !== centre); const guess = sameDoctor(name, here.length > 0 ? here : doctors);
  return (
    <Field label="Which doctor is this?">
      <select name="doctor" value={value ?? guess?.id ?? ''} onChange={(e) => onPick(e.target.value)} className={field}><option value="">Choose the doctor</option>{here.map((d) => <option key={d.id} value={d.id}>{doctorText(d)}</option>)}{others.length > 0 ? <optgroup label="Other hospitals">{others.map((d) => <option key={d.id} value={d.id}>{doctorText(d)}</option>)}</optgroup> : null}</select>
      <span className="mt-1 block text-xs text-slate-600">{doctors.length === 0 ? 'Every doctor on the list has a sign-in already. Add the doctor under Settings, Consultants first.' : 'Without this the doctor signs in to an empty day.'}</span>
    </Field>
  );
}

/** Everything a new colleague needs, on one page. */
export function AddPerson({ choices, home }: { choices: StaffChoices; home: string }) {
  const [state, action] = useFormState<StaffState, FormData>(addPerson, {}); const v = state.values ?? {};
  const [name, setName] = useState(v.name ?? ''); const [centre, setCentre] = useState(v.centre ?? home); const [role, setRole] = useState(v.role ?? ''); const [role2, setRole2] = useState(v.role2 ?? ''); const [doctor, setDoc] = useState<string | null>(v.doctor || null);
  const isDoctor = [role, role2].some((id) => choices.roles.find((r) => r.id === id)?.code === 'consultant'); const roles = choices.roles.filter((r) => !r.group); const group = choices.roles.filter((r) => r.group);
  const options = <>{roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}{group.length > 0 ? <optgroup label="For all hospitals">{group.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup> : null}</>;
  return (
    <Panel className="mt-3">
      <form action={action}>
        <div className="grid gap-x-4 gap-y-3 p-3 md:grid-cols-2 md:p-4">
          <Field label="Full name"><input name="name" required maxLength={120} autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} className={field} /></Field>
          <Field label="Mobile number"><input name="mobile" required type="tel" inputMode="numeric" autoComplete="off" defaultValue={v.mobile} className={field} /><span className="mt-1 block text-xs text-slate-600">They sign in with this number.</span></Field>
          <Field label="Role"><select name="role" required value={role} onChange={(e) => setRole(e.target.value)} className={field}><option value="">Choose</option>{options}</select></Field>
          {choices.places.length > 1 ? <Field label="Hospital"><select name="centre" value={centre} onChange={(e) => setCentre(e.target.value)} className={field}>{choices.places.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></Field> : <input type="hidden" hidden name="centre" value={centre} />}
          <Field label="Second role (only if needed)"><select name="role2" value={role2} onChange={(e) => setRole2(e.target.value)} className={field}><option value="">None</option>{options}</select></Field>
          <Field label="Screen language"><select name="language" defaultValue={v.language ?? 'en'} className={field}><option value="en">English</option><option value="gu">Gujarati</option><option value="hi">Hindi</option></select></Field>
          {isDoctor ? <DoctorPick doctors={choices.doctors} centre={centre} name={name} value={doctor} onPick={setDoc} /> : null}
          <Field label="HRMS employee number (only if needed)"><input name="employee" maxLength={40} autoComplete="off" defaultValue={v.employee} className={field} /></Field>
        </div>
        {state.error ? <div className="px-3 pb-3 md:px-4"><Problem error={state.error} /></div> : null}
        <div className="flex items-center justify-end gap-2 border-t border-line bg-slate-50 px-3 py-2.5 md:px-4"><Link href="/settings/staff" className={btn('quiet', 'md')}>Back to the list</Link><Go kind="main" wide={false}>Save, then make the PIN link</Go></div>
      </form>
    </Panel>
  );
}

/** The roles of one person: what they see and which work comes to them. */
export function Roles({ card, choices }: { card: StaffCard; choices: StaffChoices }) {
  const [role, setRole] = useState(''); const [centre, setCentre] = useState(choices.places.some((c) => c.id === card.home) ? card.home : choices.places[0]?.id ?? ''); const group = choices.roles.find((r) => r.id === role)?.group ?? false;
  return (
    <Panel>
      <PanelHead title="Roles" note="What they see, and which work comes to them" />
      {card.roles.length === 0 ? <p className="border-b border-line bg-amber-50 px-3 py-2 text-grid font-medium text-amber-950">No role yet. Without a role nothing can be opened.</p> : (
        <ul className="divide-y divide-line border-b border-line">{card.roles.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-grid"><span className="min-w-0 flex-1"><span className="font-semibold">{r.name}</span> <span className="text-slate-600">{r.centre ? <span data-keep-words>{r.centre}</span> : 'All hospitals'}</span></span>
            {r.mine ? <Sure action={takeRole} fields={{ staff: card.id, id: r.id }} ask="Take this role away? Work that waits for this person goes back to the desk." yes="Take away" className={cx(btn('quiet'), 'max-lg:h-11')}>Take away</Sure> : null}</li>))}</ul>)}
      <Act action={giveRole} fields={{ staff: card.id }} onDone={() => setRole('')} className="p-3">
        <div className="flex flex-wrap items-end gap-2">
          <label className="min-w-[12rem] flex-1"><span className="mb-1 block text-xs font-medium text-slate-600">Give a role</span><select name="role" required value={role} onChange={(e) => setRole(e.target.value)} className={field}><option value="">Choose</option>{choices.roles.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></label>
          {choices.places.length > 1 && !group ? <label className="min-w-[9rem]"><span className="mb-1 block text-xs font-medium text-slate-600">Hospital</span><select name="centre" value={centre} onChange={(e) => setCentre(e.target.value)} className={field}>{choices.places.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}{choices.all ? <option value="">All hospitals</option> : null}</select></label> : <input type="hidden" hidden name="centre" value={group ? '' : centre} />}
          <Go kind="plain" wide={false}>Give this role</Go>
        </div>
      </Act>
    </Panel>
  );
}

/** For somebody with the role of a doctor: which doctor of the list signs in here. */
export function DoctorLink({ card, choices }: { card: StaffCard; choices: StaffChoices }) {
  const [doctor, setDoc] = useState<string | null>(null);
  return (
    <Panel>
      <PanelHead title="Doctor" note="Whose patients this person sees">{card.doctor ? null : <Chip tone="bad">Not chosen yet</Chip>}</PanelHead>
      {card.doctor ? (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2.5 text-grid"><span className="min-w-0 flex-1" data-keep-words><b className="font-semibold">{card.doctor.name}</b>, {card.doctor.speciality}, {card.doctor.centre}</span>
          <Sure action={setDoctor} fields={{ staff: card.id, doctor: '' }} ask="Take this doctor off the account? The person then sees no patients." yes="Take off" className={cx(btn('quiet'), 'max-lg:h-11')}>Change</Sure></div>
      ) : (
        <Act action={setDoctor} fields={{ staff: card.id }} className="space-y-2 p-3"><DoctorPick doctors={choices.doctors} centre={card.home} name={card.name} value={doctor} onPick={setDoc} /><Go kind="main" wide={false}>Save the doctor</Go></Act>
      )}
    </Panel>
  );
}
