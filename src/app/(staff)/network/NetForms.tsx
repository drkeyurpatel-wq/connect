'use client';

import { useEffect, useRef, useState } from 'react';
import { useFormState } from 'react-dom';
import { MapPin, Users } from 'lucide-react';
import Link from '@/components/shared/Link';
import { Foot, Group, Tick, Whole } from '@/components/hq/Office';
import { Act, Field, Go, Pick } from '@/components/hq/step-parts';
import { btn, Chip, cx, field, Panel, PanelHead, TWO } from '@/components/hq/ui';
import { poll } from '@/lib/presence';
import { addContract, addCorporateLead, addReferral, logVisit, saveAccount, saveReferrer, type Known, type NetState } from './actions';

type Option = { value: string; label: string };
const area = 'w-full rounded-md border border-slate-300 bg-white px-2.5 py-2 text-base xl:text-grid';
const TIERS: [string, string][] = [['A', 'A, most patients'], ['B', 'B'], ['C', 'C, now and then']];
const KINDS: [string, string][] = [['doctor', 'Doctor'], ['clinic', 'Clinic'], ['hospital', 'Hospital or nursing home'], ['other', 'Other']];
const ACCOUNTS: [string, string][] = [['corporate', 'Company'], ['insurer', 'Insurer'], ['tpa', 'TPA'], ['government', 'Government scheme'], ['other', 'Other']];

function Select({ name, value, options, empty, need }: { name: string; value: string; options: Option[]; empty?: string; need?: boolean }) {
  return <select name={name} defaultValue={value} required={need} className={field}>{empty !== undefined ? <option value="">{empty}</option> : null}{options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>;
}

/** Who is on the list already with this number or a name like it. Asked while the name is typed. */
function useKnown(of: 'referrer' | 'account', name: string, mobile: string, not?: string) {
  const [rows, setRows] = useState<Known[] | null>(null); const digits = mobile.replace(/\D/g, '');
  useEffect(() => {
    if (name.trim().replace(/^(dr|mr|mrs|ms|smt|shri)\.?\s*/i, '').length < 3 && digits.length < 10) { setRows(null); return; }
    let on = true; const t = setTimeout(async () => { const r = await poll(`/api/board?what=known&of=${of}&name=${encodeURIComponent(name.trim())}&mobile=${digits}${not ? `&not=${not}` : ''}`).catch(() => null); const d = r?.ok ? ((await r.json()) as Known[]) : null; if (on && d) setRows(d); }, 300);
    return () => { on = false; clearTimeout(t); };
  }, [of, name, digits, not]);
  return rows;
}
function KnownPanel({ rows, base, what }: { rows: Known[] | null; base: string; what: string }) {
  return (
    <Panel><PanelHead title="On the list already?" icon={Users} />
      {rows === null ? <p className="p-3 text-grid text-slate-600">{what}</p> : rows.length === 0 ? <p className="p-3 text-grid text-emerald-800">Nobody with this name or number yet.</p> : (
        <ul className="divide-y divide-line">{rows.map((k) => (
          <li key={k.id}><Link href={`${base}/${k.id}`} className="block px-3 py-2 text-grid hover:bg-slate-50"><span className="flex flex-wrap items-center gap-1.5"><b className="font-semibold" data-keep-words>{k.name}</b>{k.same_number ? <Chip tone="bad">Same number</Chip> : k.same_name ? <Chip tone="warn">Same name</Chip> : null}{k.active ? null : <Chip>No longer in touch</Chip>}</span><span className="block text-xs text-slate-600" data-keep-words>{[k.where, k.centre.replace(/^Health1 /, '')].filter(Boolean).join(', ')}</span></Link></li>))}</ul>)}
    </Panel>
  );
}
/** The number or the very name is on the list. Two entries for one doctor would split the patients they sent. */
function TwiceBox({ state, base }: { state: NetState; base: string }) {
  const k = state.known; if (!k) return null;
  return (
    <div role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-grid text-amber-950">
      <p><b className="font-semibold" data-keep-words>{k.name}</b>{k.where ? <span data-keep-words>, {k.where}</span> : null} <span>{k.same_number ? 'is on the list with this number.' : 'is on the list with this name.'}</span> <span>Two entries for one split the patients they sent.</span></p>
      <div className="mt-2 flex flex-wrap gap-2"><Link href={`${base}/${k.id}`} className={btn('plain', 'md')}>Open that entry</Link><button type="submit" name="sure" value="1" className={btn('plain', 'md')}>It is somebody else, save</button></div>
    </div>
  );
}

/** Add a referring doctor, clinic or hospital, or change what is known. No fee or payout is written anywhere. */
export function ReferrerForm({ centres, staff, specialities, current }: { centres: Option[]; staff: Option[]; specialities: string[]; current?: Record<string, string> }) {
  const [state, action] = useFormState<NetState, FormData>(saveReferrer, {}); const v = state.values ?? current ?? {};
  const [name, setName] = useState(v.full_name ?? ''); const [mobile, setMobile] = useState(v.mobile ?? ''); const [kind, setKind] = useState(v.kind || 'doctor'); const [tier, setTier] = useState(v.tier || 'B'); const known = useKnown('referrer', name, mobile, current?.id);
  return (
    <form action={action} className={TWO}>
      <input type="hidden" hidden name="id" value={current?.id ?? ''} />
      <div className="min-w-0 space-y-3">
        <Group title="Who it is">
          <Whole><Pick name="kind" label="Kind" options={KINDS} value={kind} onPick={setKind} /></Whole>
          <Field label="Name"><input name="full_name" required minLength={2} maxLength={120} value={name} onChange={(e) => setName(e.target.value)} placeholder="For example: Dr R Mehta" className={field} autoFocus={!current} autoComplete="off" /></Field>
          <Field label="Mobile"><input name="mobile" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} className={field} autoComplete="off" /></Field>
          <Field label="Speciality"><input name="speciality_text" list="net-spec" maxLength={120} defaultValue={v.speciality_text ?? ''} className={field} autoComplete="off" /><datalist id="net-spec">{specialities.map((s) => <option key={s} value={s} />)}</datalist></Field>
          <Field label="Clinic or hospital name"><input name="clinic_name" maxLength={160} defaultValue={v.clinic_name ?? ''} className={field} /></Field>
          <Field label="Area"><input name="area" maxLength={80} defaultValue={v.area ?? ''} className={field} /></Field>
          <Field label="City"><input name="city" maxLength={80} defaultValue={v.city ?? ''} className={field} /></Field>
          <Whole><Field label="When they see patients"><input name="clinic_timings" maxLength={200} defaultValue={v.clinic_timings ?? ''} placeholder="For example: Mon to Sat, 10 am to 1 pm" className={field} /></Field></Whole>
        </Group>
        <Group title="Health1 and this doctor" cols={2}>
          <Whole><Pick name="tier" label="Importance" options={TIERS} value={tier} onPick={setTier} /></Whole>
          <Field label="Hospital"><Select name="centre_id" value={v.centre_id || (centres.length === 1 ? centres[0].value : '')} options={centres} empty={centres.length === 1 ? undefined : 'Pick a hospital'} need /></Field>
          <Field label="Who keeps in touch"><Select name="owner_staff_id" value={v.owner_staff_id ?? ''} options={staff} empty="Nobody yet" /></Field>
          <Whole><Field label="Note"><textarea name="notes" maxLength={1000} rows={3} defaultValue={v.notes ?? ''} className={area} /></Field></Whole>
          {current ? <Whole><Tick name="inactive" on={current.active === 'false'} note="Stays on record with the patients they sent, and leaves the lists.">No longer in touch</Tick></Whole> : null}
        </Group>
        <TwiceBox state={state} base="/network/referrers" />
        <Foot save={current ? 'Save the changes' : 'Add to the list'} error={state.error}>{name.trim() ? <><b className="font-semibold text-slate-900" data-keep-words>{name.trim()}</b>, <span>{KINDS.find(([k]) => k === kind)?.[1]}</span></> : 'Only the name and the hospital are needed. The rest can come later.'}</Foot>
      </div>
      <aside className="space-y-3">
        <KnownPanel rows={known} base="/network/referrers" what="Type a name or a number. Whoever is on the list already comes up here." />
        {current ? null : <Panel><PanelHead title="What happens next" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>Patients they send are counted here, with how far each has come.</li><li>Whoever keeps in touch is reminded when a visit is due.</li><li>Only names and results are kept. No fee and no payment, for anybody.</li></ul></Panel>}
      </aside>
    </form>
  );
}

/** Write down a visit. "Add my location" asks the phone where it is; the visit can be saved without it. */
export function VisitForm({ referrerId, today }: { referrerId: string; today: string }) {
  const [place, setPlace] = useState<{ lat: number; lng: number } | null>(null); const [note, setNote] = useState(''); const [n, setN] = useState(0); const box = useRef<HTMLDivElement>(null);
  const locate = () => {
    if (!navigator.geolocation) { setNote('This phone cannot give a location.'); return; }
    setNote('Finding where you are…');
    navigator.geolocation.getCurrentPosition((p) => { setPlace({ lat: p.coords.latitude, lng: p.coords.longitude }); setNote('Location added.'); }, () => setNote('Location not allowed. You can still save the visit.'), { timeout: 10000 });
  };
  return (
    <div ref={box}><Act<NetState> key={n} action={logVisit} fields={{ referrer_id: referrerId, lat: String(place?.lat ?? ''), lng: String(place?.lng ?? '') }} onDone={() => { setN((x) => x + 1); setPlace(null); setNote('Visit written down.'); }} className="space-y-2.5">{(state) => <>
      <Field label="What was said at the visit"><textarea name="notes" required minLength={3} maxLength={1000} rows={3} defaultValue={state.values?.notes ?? ''} className={area} /></Field>
      <div className="grid grid-cols-2 items-end gap-2"><Field label="Next visit on"><input type="date" name="next_visit_on" min={today} defaultValue={state.values?.next_visit_on ?? ''} className={field} /></Field><button type="button" onClick={locate} className={cx(btn('plain', 'md'), 'w-full max-xl:h-11 xl:h-9')}><MapPin className="h-4 w-4" aria-hidden /><span>{place ? 'Location added' : 'Add my location'}</span></button></div>
      <Go>Save the visit</Go></>}</Act>{note ? <p role="status" className="mt-1.5 text-xs text-slate-700">{note}</p> : null}</div>
  );
}

function PersonFields({ values: v, who }: { values: Record<string, string>; who: string }) {
  return (
    <>
      <Field label={who}><input name="full_name" required minLength={2} maxLength={120} defaultValue={v.full_name ?? ''} className={field} autoComplete="off" /></Field>
      <Field label="Mobile"><input name="mobile" required inputMode="numeric" defaultValue={v.mobile ?? ''} className={field} autoComplete="off" /></Field>
      <Field label="What they need"><input name="note" maxLength={500} defaultValue={v.note ?? ''} className={field} placeholder="In the patient’s own words" /></Field>
    </>
  );
}

export function ReferralForm({ referrerId, referrerName }: { referrerId: string; referrerName: string }) {
  const [n, setN] = useState(0);
  return (
    <><Act<NetState> key={n} action={addReferral} fields={{ referrer_id: referrerId }} onDone={() => setN((x) => x + 1)} className="grid gap-3 sm:grid-cols-3">{(state) => <>
      <PersonFields values={state.values ?? {}} who="Patient’s name" />
      <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-1"><Tick name="share_status"><span>The patient agrees that</span> <span data-keep-words>{referrerName}</span> <span>may be told how they are doing</span></Tick><Tick name="is_training">Practice record</Tick><span className="ml-auto max-sm:w-full"><Go wide={false}>Add the patient</Go></span></div></>}</Act>
      {n > 0 ? <p role="status" className="mt-2 text-grid font-medium text-emerald-800">Added. The call centre calls the patient.</p> : null}</>
  );
}

/** Add a company, an insurer or a scheme, or change what is known. */
export function AccountForm({ centres, staff, current }: { centres: Option[]; staff: Option[]; current?: Record<string, string> }) {
  const [state, action] = useFormState<NetState, FormData>(saveAccount, {}); const v = state.values ?? current ?? {};
  const [name, setName] = useState(v.name ?? ''); const [mobile, setMobile] = useState(v.contact_mobile ?? ''); const [kind, setKind] = useState(v.kind || 'corporate'); const known = useKnown('account', name, mobile, current?.id);
  return (
    <form action={action} className={TWO}>
      <input type="hidden" hidden name="id" value={current?.id ?? ''} />
      <div className="min-w-0 space-y-3">
        <Group title="The company">
          <Whole><Pick name="kind" label="Kind" options={ACCOUNTS} value={kind} onPick={setKind} /></Whole>
          <Field label="Name"><input name="name" required minLength={2} maxLength={160} value={name} onChange={(e) => setName(e.target.value)} className={field} autoFocus={!current} autoComplete="off" /></Field>
          <Field label="People who work there"><input name="employee_count" inputMode="numeric" defaultValue={v.employee_count ?? ''} className={field} /></Field>
          <Field label="Credit, in days"><input name="credit_days" inputMode="numeric" defaultValue={v.credit_days ?? ''} className={field} /></Field>
        </Group>
        <Group title="Who we talk to there">
          <Field label="Name"><input name="contact_name" maxLength={120} defaultValue={v.contact_name ?? ''} className={field} /></Field>
          <Field label="Mobile"><input name="contact_mobile" inputMode="numeric" value={mobile} onChange={(e) => setMobile(e.target.value)} className={field} autoComplete="off" /></Field>
          <Field label="Email"><input name="contact_email" type="email" maxLength={160} defaultValue={v.contact_email ?? ''} className={field} /></Field>
        </Group>
        <Group title="Health1 and this company" cols={2}>
          <Field label="Hospital"><Select name="centre_id" value={v.centre_id || (centres.length === 1 ? centres[0].value : '')} options={centres} empty={centres.length === 1 ? undefined : 'Pick a hospital'} need /></Field>
          <Field label="Who keeps in touch"><Select name="owner_staff_id" value={v.owner_staff_id ?? ''} options={staff} empty="Nobody yet" /></Field>
          <Whole><Field label="Note"><textarea name="notes" maxLength={1000} rows={3} defaultValue={v.notes ?? ''} className={area} /></Field></Whole>
          {current ? <Whole><Tick name="inactive" on={current.active === 'false'} note="Stays on record with its patients, and leaves the lists.">We no longer work with them</Tick></Whole> : null}
        </Group>
        <TwiceBox state={state} base="/network/accounts" />
        <Foot save={current ? 'Save the changes' : 'Add to the list'} error={state.error}>{name.trim() ? <><b className="font-semibold text-slate-900" data-keep-words>{name.trim()}</b>, <span>{ACCOUNTS.find(([k]) => k === kind)?.[1]}</span></> : 'Only the name and the hospital are needed. The rest can come later.'}</Foot>
      </div>
      <aside className="space-y-3">
        <KnownPanel rows={known} base="/network/accounts" what="Type a name or a number. Whoever is on the list already comes up here." />
        {current ? null : <Panel><PanelHead title="What happens next" /><ul className="space-y-1.5 p-3 text-grid text-slate-700"><li>Add the contract on the next page. Sixty days before it ends, whoever keeps in touch is asked to renew it.</li><li>Enquiries and admissions through the company are counted there.</li></ul></Panel>}
      </aside>
    </form>
  );
}

export function ContractForm({ accountId }: { accountId: string }) {
  const [n, setN] = useState(0);
  return (
    <><Act<NetState> key={n} action={addContract} fields={{ account_id: accountId }} onDone={() => setN((x) => x + 1)} className="space-y-2.5">{(state) => { const v = state.values ?? {}; return <>
      <Field label="Name of the contract"><input name="title" required minLength={2} maxLength={160} defaultValue={v.title ?? ''} placeholder="For example: Rates 2027" className={field} /></Field>
      <div className="grid grid-cols-2 gap-2"><Field label="First day"><input type="date" name="starts_on" required defaultValue={v.starts_on ?? ''} className={field} /></Field><Field label="Last day"><input type="date" name="ends_on" required defaultValue={v.ends_on ?? ''} className={field} /></Field></div>
      <Field label="Note on the rates"><input name="tariff_note" maxLength={500} defaultValue={v.tariff_note ?? ''} className={field} /></Field>
      <Go>Add the contract</Go></>; }}</Act>{n > 0 ? <p role="status" className="mt-2 text-grid font-medium text-emerald-800">Contract added.</p> : null}</>
  );
}

export function CorporateLeadForm({ accountId }: { accountId: string }) {
  const [n, setN] = useState(0);
  return (
    <><Act<NetState> key={n} action={addCorporateLead} fields={{ account_id: accountId }} onDone={() => setN((x) => x + 1)} className="grid gap-3 sm:grid-cols-3">{(state) => <>
      <PersonFields values={state.values ?? {}} who="Name" />
      <div className="col-span-full flex flex-wrap items-center gap-x-5 gap-y-1"><Tick name="is_training">Practice record</Tick><span className="ml-auto max-sm:w-full"><Go wide={false}>Add the enquiry</Go></span></div></>}</Act>
      {n > 0 ? <p role="status" className="mt-2 text-grid font-medium text-emerald-800">Added. The call centre calls them.</p> : null}</>
  );
}
